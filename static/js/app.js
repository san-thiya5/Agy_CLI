// Application State
let releaseEntries = [];
let activeCategory = 'all';
let searchQuery = '';
let selectedItem = null;

// Progress Ring Configuration
const CIRCLE_RADIUS = 12;
const CIRCUMFERENCE = 2 * Math.PI * CIRCLE_RADIUS;

// DOM Elements
const notesContainer = document.getElementById('notes-container');
const loadingState = document.getElementById('loading-state');
const errorState = document.getElementById('error-state');
const emptyState = document.getElementById('empty-state');
const errorTitle = document.getElementById('error-title');
const errorMessage = document.getElementById('error-message');

const searchInput = document.getElementById('search-input');
const clearSearchBtn = document.getElementById('clear-search');
const refreshBtn = document.getElementById('refresh-btn');
const retryBtn = document.getElementById('retry-btn');
const clearFiltersBtn = document.getElementById('clear-filters-btn');
const lastUpdatedText = document.getElementById('last-updated-text');
const categoryFilters = document.getElementById('category-filters');

// Modal Elements
const tweetModal = document.getElementById('tweet-modal');
const closeModalBtn = document.getElementById('close-modal-btn');
const tweetTextarea = document.getElementById('tweet-textarea');
const mockTweetText = document.getElementById('mock-tweet-text');
const charCountText = document.getElementById('char-count');
const progressRingCircle = document.getElementById('progress-ring-circle');
const sendTweetBtn = document.getElementById('send-tweet-btn');
const copyTweetBtn = document.getElementById('copy-tweet-btn');

// Initialize App
document.addEventListener('DOMContentLoaded', () => {
    setupEventListeners();
    fetchNotes(false);
    initProgressRing();
});

// Setup Progress Ring
function initProgressRing() {
    if (progressRingCircle) {
        progressRingCircle.style.strokeDasharray = `${CIRCUMFERENCE} ${CIRCUMFERENCE}`;
        progressRingCircle.style.strokeDashoffset = CIRCUMFERENCE;
    }
}

// Event Listeners
function setupEventListeners() {
    // Refresh buttons
    refreshBtn.addEventListener('click', () => fetchNotes(true));
    retryBtn.addEventListener('click', () => fetchNotes(true));
    
    // Search inputs
    searchInput.addEventListener('input', (e) => {
        searchQuery = e.target.value.toLowerCase().strip();
        clearSearchBtn.style.display = searchQuery.length > 0 ? 'flex' : 'none';
        renderFeed();
    });
    
    clearSearchBtn.addEventListener('click', () => {
        searchInput.value = '';
        searchQuery = '';
        clearSearchBtn.style.display = 'none';
        searchInput.focus();
        renderFeed();
    });
    
    // Category chips
    categoryFilters.addEventListener('click', (e) => {
        const chip = e.target.closest('.filter-chip');
        if (!chip) return;
        
        // Remove active class from all
        document.querySelectorAll('.filter-chip').forEach(c => c.classList.remove('active'));
        chip.classList.add('active');
        
        activeCategory = chip.dataset.type;
        renderFeed();
    });

    clearFiltersBtn.addEventListener('click', () => {
        searchInput.value = '';
        searchQuery = '';
        clearSearchBtn.style.display = 'none';
        
        document.querySelectorAll('.filter-chip').forEach(c => c.classList.remove('active'));
        document.querySelector('.filter-chip[data-type="all"]').classList.add('active');
        
        activeCategory = 'all';
        renderFeed();
    });
    
    // Modal events
    closeModalBtn.addEventListener('click', closeComposer);
    
    // Close modal on click outside content
    tweetModal.addEventListener('click', (e) => {
        if (e.target === tweetModal) {
            closeComposer();
        }
    });
    
    // Realtime tweet updates
    tweetTextarea.addEventListener('input', handleTweetInput);
    
    // Copy Tweet
    copyTweetBtn.addEventListener('click', copyTweetToClipboard);
    
    // Send Tweet
    sendTweetBtn.addEventListener('click', sendTweetToX);
}

// Helper: Strip spaces
String.prototype.strip = function() {
    return this.replace(/^\s+|\s+$/g, '');
};

// Fetch release notes from backend Flask API
async function fetchNotes(forceRefresh = false) {
    showLoading(true);
    
    const refreshIcon = refreshBtn.querySelector('.spinner-icon');
    if (refreshIcon) refreshIcon.classList.add('spinning');
    refreshBtn.disabled = true;
    
    try {
        const response = await fetch(`/api/notes?refresh=${forceRefresh}`);
        const data = await response.json();
        
        if (data.success) {
            releaseEntries = data.entries;
            
            // Format last updated text
            const dateStr = data.timestamp;
            const sourceStr = data.source === 'cache' ? 'cached' : 'live';
            lastUpdatedText.textContent = `Updated: ${dateStr} (${sourceStr})`;
            
            if (data.warning) {
                showToast(data.warning, true);
            }
            
            updateCategoryCounts();
            renderFeed();
            
            if (forceRefresh) {
                showToast("Feed refreshed successfully!");
            }
        } else {
            showError("API Error", data.error || "Failed parsing the release feed.");
        }
    } catch (err) {
        showError("Connection Failed", "Unable to connect to Flask server. Make sure it is running.");
        console.error(err);
    } finally {
        showLoading(false);
        if (refreshIcon) refreshIcon.classList.remove('spinning');
        refreshBtn.disabled = false;
    }
}

// Display Loading/Feed States
function showLoading(isLoading) {
    if (isLoading) {
        loadingState.classList.remove('hidden');
        notesContainer.classList.add('hidden');
        errorState.classList.add('hidden');
        emptyState.classList.add('hidden');
    } else {
        loadingState.classList.add('hidden');
    }
}

function showError(title, message) {
    errorTitle.textContent = title;
    errorMessage.textContent = message;
    errorState.classList.remove('hidden');
    notesContainer.classList.add('hidden');
    emptyState.classList.add('hidden');
    loadingState.classList.add('hidden');
}

// Update the count pills on the filters dynamically
function updateCategoryCounts() {
    const counts = {
        all: 0,
        Feature: 0,
        Announcement: 0,
        Issue: 0,
        Deprecation: 0,
        Other: 0
    };
    
    releaseEntries.forEach(entry => {
        entry.items.forEach(item => {
            counts.all++;
            const type = item.type;
            if (counts.hasOwnProperty(type)) {
                counts[type]++;
            } else {
                counts.Other++;
            }
        });
    });
    
    document.getElementById('count-all').textContent = counts.all;
    document.getElementById('count-feature').textContent = counts.Feature;
    document.getElementById('count-announcement').textContent = counts.Announcement;
    document.getElementById('count-issue').textContent = counts.Issue;
    document.getElementById('count-deprecation').textContent = counts.Deprecation;
    document.getElementById('count-other').textContent = counts.Other;
}

// Category matching helper
function isCategoryMatch(itemType, filterType) {
    if (filterType === 'all') return true;
    if (filterType === 'Other') {
        const standardTypes = ['Feature', 'Announcement', 'Issue', 'Deprecation'];
        return !standardTypes.includes(itemType);
    }
    return itemType === filterType;
}

// Filter and Render notes feed
function renderFeed() {
    notesContainer.innerHTML = '';
    let visibleEntriesCount = 0;
    
    releaseEntries.forEach(entry => {
        // Filter items within this entry
        const filteredItems = entry.items.filter(item => {
            const matchesCategory = isCategoryMatch(item.type, activeCategory);
            const matchesSearch = searchQuery === '' || 
                                  item.type.toLowerCase().includes(searchQuery) || 
                                  item.text.toLowerCase().includes(searchQuery) ||
                                  entry.date.toLowerCase().includes(searchQuery);
            return matchesCategory && matchesSearch;
        });
        
        if (filteredItems.length > 0) {
            visibleEntriesCount++;
            
            // Create Date Group Element
            const dateGroup = document.createElement('div');
            dateGroup.className = 'date-group';
            
            const dateHeader = document.createElement('div');
            dateHeader.className = 'date-header';
            dateHeader.innerHTML = `
                <svg class="date-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
                    <line x1="16" y1="2" x2="16" y2="6"></line>
                    <line x1="8" y1="2" x2="8" y2="6"></line>
                    <line x1="3" y1="10" x2="21" y2="10"></line>
                </svg>
                <h3 class="date-title">${entry.date}</h3>
                <div class="date-divider"></div>
            `;
            dateGroup.appendChild(dateHeader);
            
            // Create Cards for items
            filteredItems.forEach(item => {
                const card = document.createElement('div');
                const cleanType = item.type.toLowerCase();
                const typeClass = ['feature', 'announcement', 'issue', 'deprecation'].includes(cleanType) ? cleanType : 'other';
                card.className = `release-card category-${typeClass}`;
                
                card.innerHTML = `
                    <div class="card-header">
                        <span class="badge ${typeClass}">${item.type}</span>
                    </div>
                    <div class="card-body">
                        ${item.html}
                    </div>
                    <div class="card-actions">
                        <a href="${entry.link}" target="_blank" class="card-link" title="Open Google Cloud Official Release Notes page">
                            <span>Google Source</span>
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path>
                                <polyline points="15 3 21 3 21 9"></polyline>
                                <line x1="10" y1="14" x2="21" y2="3"></line>
                            </svg>
                        </a>
                        <button class="btn-tweet-action" data-id="${item.id}" title="Select this update to compose a tweet">
                            <svg viewBox="0 0 24 24" fill="currentColor">
                                <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/>
                            </svg>
                            <span>Share Update</span>
                        </button>
                    </div>
                `;
                
                // Add event listener to the Tweet Action button
                card.querySelector('.btn-tweet-action').addEventListener('click', () => {
                    openComposer(entry, item);
                });
                
                dateGroup.appendChild(card);
            });
            
            notesContainer.appendChild(dateGroup);
        }
    });
    
    // Handle Empty State
    if (visibleEntriesCount === 0) {
        notesContainer.classList.add('hidden');
        emptyState.classList.remove('hidden');
    } else {
        notesContainer.classList.remove('hidden');
        emptyState.classList.add('hidden');
    }
}

// Generate default tweet text
function generateDefaultTweet(entry, item) {
    let emoji = 'ℹ️';
    const typeLower = item.type.toLowerCase();
    
    if (typeLower === 'feature') emoji = '🚀';
    else if (typeLower === 'announcement') emoji = '📢';
    else if (typeLower === 'issue') emoji = '⚠️';
    else if (typeLower === 'deprecation') emoji = '🛑';
    
    // Header
    const header = `Google BigQuery ${item.type} (${entry.date})\n\n`;
    
    // Content (clean text)
    let body = item.text;
    
    // Link to append
    const link = `\n\nRead more: ${entry.link}`;
    const hashtags = `\n#BigQuery #GoogleCloud #DataEngineering`;
    
    // Character checks (standard tweet max 280)
    // Compute space left for body
    const metaLength = emoji.length + header.length + link.length + hashtags.length + 5; // buffer
    const maxBodyLength = 280 - metaLength;
    
    if (body.length > maxBodyLength) {
        body = body.slice(0, maxBodyLength - 3).strip() + '...';
    }
    
    return `${emoji} ${header}${body}${link}${hashtags}`;
}

// Open Tweet Composer Modal
function openComposer(entry, item) {
    selectedItem = { entry, item };
    const defaultText = generateDefaultTweet(entry, item);
    
    tweetTextarea.value = defaultText;
    updateTweetState(defaultText);
    
    tweetModal.classList.remove('hidden');
    document.body.style.overflow = 'hidden'; // Disable scroll on background
    tweetTextarea.focus();
}

// Close Tweet Composer Modal
function closeComposer() {
    tweetModal.classList.add('hidden');
    document.body.style.overflow = ''; // Restore scroll
    selectedItem = null;
}

// Handle textarea changes
function handleTweetInput(e) {
    const text = e.target.value;
    updateTweetState(text);
}

// Update Tweet characters, preview, and progress ring
function updateTweetState(text) {
    // 1. Update character count text
    const textLength = text.length;
    const remaining = 280 - textLength;
    
    charCountText.textContent = remaining;
    
    // Character count classes for danger zones
    charCountText.classList.remove('warning', 'danger');
    if (remaining <= 20 && remaining > 0) {
        charCountText.classList.add('warning');
    } else if (remaining <= 0) {
        charCountText.classList.add('danger');
    }
    
    // 2. Update Progress Ring
    const progress = Math.min(textLength, 280) / 280;
    const offset = CIRCUMFERENCE - (progress * CIRCUMFERENCE);
    
    progressRingCircle.style.strokeDashoffset = offset;
    
    // Ring color indicator
    if (textLength >= 280) {
        progressRingCircle.style.stroke = '#ef4444'; // Red
    } else if (textLength >= 260) {
        progressRingCircle.style.stroke = '#f59e0b'; // Amber
    } else {
        progressRingCircle.style.stroke = '#1d9bf0'; // X Blue
    }
    
    // Disable or Enable Tweet button
    if (textLength === 0 || textLength > 280) {
        sendTweetBtn.disabled = true;
        sendTweetBtn.style.opacity = '0.5';
        sendTweetBtn.style.cursor = 'not-allowed';
    } else {
        sendTweetBtn.disabled = false;
        sendTweetBtn.style.opacity = '1';
        sendTweetBtn.style.cursor = 'pointer';
    }
    
    // 3. Update live mock preview
    // Format links and hashtags inside the mock preview to look blue
    mockTweetText.innerHTML = formatMockText(text);
}

// Simple text formatter for mock tweet link visual decoration
function formatMockText(text) {
    // Escape HTML first
    let escaped = text
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");
        
    // Format hashtags
    escaped = escaped.replace(/(#[a-zA-Z0-9_]+)/g, '<span class="x-hashtag">$1</span>');
    
    // Format URLs
    escaped = escaped.replace(/(https?:\/\/[^\s]+)/g, '<span class="x-link">$1</span>');
    
    return escaped;
}

// Copy Tweet text to Clipboard
async function copyTweetToClipboard() {
    const text = tweetTextarea.value;
    try {
        await navigator.clipboard.writeText(text);
        showToast("Tweet text copied to clipboard!");
    } catch (err) {
        showToast("Failed to copy text. Please select and copy manually.", true);
    }
}

// Open Twitter Web Intent link
function sendTweetToX() {
    const text = tweetTextarea.value;
    if (text.length === 0 || text.length > 280) return;
    
    const intentUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`;
    window.open(intentUrl, '_blank', 'noopener,noreferrer,width=550,height=420');
    
    closeComposer();
    showToast("Opening X (Twitter) Web Intent...");
}

// Custom Toast notification utility
function showToast(message, isError = false) {
    const toast = document.getElementById('toast');
    toast.textContent = message;
    
    if (isError) {
        toast.classList.add('error');
    } else {
        toast.classList.remove('error');
    }
    
    toast.classList.remove('hidden');
    // Force reflow
    toast.offsetHeight;
    toast.classList.add('show');
    
    setTimeout(() => {
        toast.classList.remove('show');
        setTimeout(() => {
            toast.classList.add('hidden');
        }, 300);
    }, 3500);
}
