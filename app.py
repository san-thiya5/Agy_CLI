import urllib.request
import xml.etree.ElementTree as ET
from bs4 import BeautifulSoup
import json
import time
from flask import Flask, jsonify, render_template, request

app = Flask(__name__)

# Simple in-memory cache
cache = {
    'data': None,
    'last_updated': 0
}
CACHE_DURATION = 300  # 5 minutes in seconds

def fetch_and_parse_feed():
    url = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"
    req = urllib.request.Request(
        url, 
        headers={'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AntigravityBigQueryTracker/1.0'}
    )
    with urllib.request.urlopen(req, timeout=15) as response:
        xml_data = response.read()
        
    root = ET.fromstring(xml_data)
    ns = {'atom': 'http://www.w3.org/2005/Atom'}
    
    entries = []
    
    for entry_idx, entry in enumerate(root.findall('atom:entry', ns)):
        title = entry.find('atom:title', ns).text.strip()
        updated = entry.find('atom:updated', ns).text.strip()
        link_elem = entry.find('atom:link[@rel="alternate"]', ns)
        link = link_elem.attrib.get('href', '').strip() if link_elem is not None else ""
        
        # Unique ID for the entry
        entry_id = entry.find('atom:id', ns).text.strip() if entry.find('atom:id', ns) is not None else f"entry-{entry_idx}"
        
        content_elem = entry.find('atom:content', ns)
        content_html = content_elem.text if content_elem is not None else ""
        
        # Parse HTML using BeautifulSoup
        soup = BeautifulSoup(content_html, 'html.parser')
        
        items = []
        current_type = "Update"
        current_elements = []
        item_idx = 0
        
        for child in soup.contents:
            if isinstance(child, str) and not child.strip():
                continue
            
            if child.name == 'h3':
                # Save previous group if it exists
                if current_elements:
                    item_html = "".join(str(e) for e in current_elements).strip()
                    # Clean up text extraction
                    temp_soup = BeautifulSoup(item_html, 'html.parser')
                    item_text = temp_soup.get_text().strip()
                    # Remove double spaces
                    item_text = " ".join(item_text.split())
                    
                    items.append({
                        'id': f"{entry_id}-item-{item_idx}",
                        'type': current_type,
                        'html': item_html,
                        'text': item_text
                    })
                    item_idx += 1
                    current_elements = []
                
                current_type = child.get_text().strip()
            else:
                current_elements.append(child)
        
        # Save the final group
        if current_elements or not items:
            item_html = "".join(str(e) for e in current_elements).strip()
            temp_soup = BeautifulSoup(item_html, 'html.parser')
            item_text = temp_soup.get_text().strip()
            item_text = " ".join(item_text.split())
            
            items.append({
                'id': f"{entry_id}-item-{item_idx}",
                'type': current_type,
                'html': item_html,
                'text': item_text
            })
            
        entries.append({
            'id': entry_id,
            'date': title,
            'updated': updated,
            'link': link,
            'items': items
        })
        
    return entries

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/notes')
def get_notes():
    force_refresh = request.args.get('refresh', 'false').lower() == 'true'
    now = time.time()
    
    if force_refresh or cache['data'] is None or (now - cache['last_updated']) > CACHE_DURATION:
        try:
            entries = fetch_and_parse_feed()
            cache['data'] = entries
            cache['last_updated'] = now
            return jsonify({
                'success': True,
                'source': 'network',
                'timestamp': time.strftime('%Y-%m-%d %H:%M:%S', time.localtime(now)),
                'entries': entries
            })
        except Exception as e:
            # If network request fails but we have cached data, return the cached data with a warning
            if cache['data'] is not None:
                return jsonify({
                    'success': True,
                    'source': 'cache_fallback',
                    'warning': f"Failed to fetch fresh data: {str(e)}. Using cached data.",
                    'timestamp': time.strftime('%Y-%m-%d %H:%M:%S', time.localtime(cache['last_updated'])),
                    'entries': cache['data']
                })
            return jsonify({
                'success': False,
                'error': str(e)
            }), 500
    else:
        return jsonify({
            'success': True,
            'source': 'cache',
            'timestamp': time.strftime('%Y-%m-%d %H:%M:%S', time.localtime(cache['last_updated'])),
            'entries': cache['data']
        })

if __name__ == '__main__':
    app.run(host='127.0.0.1', port=5000, debug=True)
