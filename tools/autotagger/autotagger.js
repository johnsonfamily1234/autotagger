// Import SDK
// eslint-disable-next-line import/no-unresolved
import DA_SDK from 'https://da.live/nx/utils/sdk.js';

function getTags(metaBlock) {
  const rows = [...metaBlock.querySelectorAll(':scope > div')];
  return rows.find((row) => {
    const [keyEl] = row.querySelectorAll('div');
    const sanitized = keyEl.textContent.trim().toLowerCase();
    return sanitized === 'tags';
  });
}

/**
 * Extract metadata from the document
 * @param {Document} doc - The parsed HTML document
 * @returns {Object} - Metadata object with key-value pairs
 */
function extractMetadata(doc) {
  const metadata = {};
  const metaBlock = doc.querySelector('.metadata');
  
  if (metaBlock) {
    const rows = [...metaBlock.querySelectorAll(':scope > div')];
    rows.forEach((row) => {
      const cells = row.querySelectorAll('div');
      if (cells.length >= 2) {
        const key = cells[0].textContent.trim().toLowerCase();
        const value = cells[1].textContent.trim();
        metadata[key] = value;
      }
    });
  }
  
  return metadata;
}

/**
 * Extract main content text from HTML document for LLM processing
 * Uses a content-focused approach to filter out navigation, headers, footers
 * @param {Document} doc - The parsed HTML document
 * @returns {Object} - Object containing extracted text and metadata
 */
function extractContentForLLM(doc) {
  // Elements to exclude from content extraction
  const excludeSelectors = [
    'header', 'nav', 'footer', 'aside',
    '.header', '.nav', '.footer', '.sidebar',
    'script', 'style', 'noscript',
    '[role="navigation"]', '[role="banner"]', '[role="contentinfo"]'
  ];
  
  // Primary content containers to prioritize
  const contentSelectors = [
    'main', 'article', '.content', '.main-content',
    '[role="main"]', '[role="article"]'
  ];
  
  let contentContainer = null;
  
  // Try to find primary content container
  for (const selector of contentSelectors) {
    contentContainer = doc.querySelector(selector);
    if (contentContainer) break;
  }
  
  // Fallback to body if no main content container found
  if (!contentContainer) {
    contentContainer = doc.body;
  }
  
  // Clone the container to avoid modifying original
  const workingContainer = contentContainer.cloneNode(true);
  
  // Remove excluded elements
  excludeSelectors.forEach(selector => {
    const elementsToRemove = workingContainer.querySelectorAll(selector);
    elementsToRemove.forEach(el => el.remove());
  });
  
  // Extract text content with some structure preservation
  const extractedContent = {
    fullText: '',
    headings: [],
    paragraphs: [],
    lists: [],
    metadata: extractMetadata(doc)
  };
  
  // Extract headings (h1-h6)
  const headings = workingContainer.querySelectorAll('h1, h2, h3, h4, h5, h6');
  headings.forEach(heading => {
    const text = heading.textContent.trim();
    if (text) {
      extractedContent.headings.push({
        level: heading.tagName.toLowerCase(),
        text: text
      });
    }
  });
  
  // Extract paragraphs
  const paragraphs = workingContainer.querySelectorAll('p');
  paragraphs.forEach(p => {
    const text = p.textContent.trim();
    if (text && text.length > 10) { // Filter out very short paragraphs
      extractedContent.paragraphs.push(text);
    }
  });
  
  // Extract list items
  const listItems = workingContainer.querySelectorAll('li');
  listItems.forEach(li => {
    const text = li.textContent.trim();
    if (text) {
      extractedContent.lists.push(text);
    }
  });
  
  // Create full text representation optimized for LLM
  let fullTextParts = [];
  
  // Add metadata context
  if (Object.keys(extractedContent.metadata).length > 0) {
    fullTextParts.push('=== DOCUMENT METADATA ===');
    Object.entries(extractedContent.metadata).forEach(([key, value]) => {
      fullTextParts.push(`${key}: ${value}`);
    });
    fullTextParts.push('');
  }
  
  // Add main content
  fullTextParts.push('=== MAIN CONTENT ===');
  
  // Get clean text from the working container
  const cleanText = workingContainer.textContent
    .replace(/\s+/g, ' ') // Normalize whitespace
    .replace(/\n\s*\n/g, '\n\n') // Normalize line breaks
    .trim();
  
  fullTextParts.push(cleanText);
  
  extractedContent.fullText = fullTextParts.join('\n');
  
  return extractedContent;
}

/**
 * Create UI elements to display extracted tags grouped by category
 * @param {Object} tagData - The tag data from the AutoTagger API
 */
function createTagUI(tagData) {
  if (!tagData) {
    console.log('No tag data available');
    return;
  }
  
  // Categories to display (only those with names, not IDs)
  const categoriesToShow = ['tasks', 'tools', 'topics', 'creative_field', 'skill_level'];
  
  // Create main container
  const mainContainer = document.createElement('div');
  mainContainer.style.cssText = `
    padding: 20px;
    font-family: Arial, sans-serif;
    max-width: 1200px;
    margin: 0 auto;
  `;
  
  // Add title
  const title = document.createElement('h1');
  title.textContent = 'AutoTagger Results';
  title.style.cssText = `
    color: #333;
    border-bottom: 2px solid #0066cc;
    padding-bottom: 10px;
    margin-bottom: 20px;
  `;
  mainContainer.appendChild(title);
  
  // Process each category
  categoriesToShow.forEach(category => {
    if (tagData[category] && Array.isArray(tagData[category]) && tagData[category].length > 0) {
      createCategorySection(mainContainer, category, tagData[category]);
    } else if (tagData[category] && typeof tagData[category] === 'string') {
      // Handle single values like skill_level
      createCategorySection(mainContainer, category, [tagData[category]]);
    }
  });
  
  // Add to document body
  document.body.appendChild(mainContainer);
}

/**
 * Create a section for a specific category of tags
 * @param {HTMLElement} container - The main container element
 * @param {string} categoryName - The name of the category
 * @param {Array} tags - Array of tag names
 */
function createCategorySection(container, categoryName, tags) {
  // Create section container
  const section = document.createElement('div');
  section.style.cssText = `
    margin-bottom: 30px;
    padding: 15px;
    border: 1px solid #ddd;
    border-radius: 8px;
    background-color: #f9f9f9;
  `;
  
  // Create category title
  const categoryTitle = document.createElement('h3');
  categoryTitle.textContent = formatCategoryName(categoryName);
  categoryTitle.style.cssText = `
    margin: 0 0 15px 0;
    color: #0066cc;
    text-transform: capitalize;
    font-size: 18px;
  `;
  section.appendChild(categoryTitle);
  
  // Create button container
  const buttonContainer = document.createElement('div');
  buttonContainer.style.cssText = `
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  `;
  
  // Create buttons for each tag
  tags.forEach(tag => {
    const button = document.createElement('button');
    button.textContent = tag;
    button.style.cssText = `
      padding: 8px 16px;
      border: 1px solid #0066cc;
      border-radius: 20px;
      background-color: #ffffff;
      color: #0066cc;
      cursor: pointer;
      font-size: 14px;
      transition: all 0.3s ease;
      white-space: nowrap;
    `;
    
    // Add hover effects
    button.addEventListener('mouseenter', () => {
      button.style.backgroundColor = '#0066cc';
      button.style.color = '#ffffff';
    });
    
    button.addEventListener('mouseleave', () => {
      button.style.backgroundColor = '#ffffff';
      button.style.color = '#0066cc';
    });
    
    // Add click handler (you can customize this)
    button.addEventListener('click', () => {
      console.log(`Clicked tag: ${tag} (Category: ${categoryName})`);
      // You can add more functionality here, like filtering or selection
    });
    
    buttonContainer.appendChild(button);
  });
  
  section.appendChild(buttonContainer);
  container.appendChild(section);
}

/**
 * Format category names for display
 * @param {string} categoryName - The raw category name
 * @returns {string} - Formatted category name
 */
function formatCategoryName(categoryName) {
  return categoryName
    .replace(/_/g, ' ')
    .replace(/\b\w/g, l => l.toUpperCase());
}

(async function init() {
	// eslint-disable-next-line no-unused-vars
	const { context, token, actions } = await DA_SDK;
	console.log('DA Context:', context);

	const { org, repo, path } = context;

	const pagePath = `https://admin.da.live/source/${org}/${repo}/${path}.html`;

	const opts = {headers: {Authorization: `Bearer ${token}`}};

	const page = await fetch(pagePath, opts);
	const pageData = await page.text();

	const parser = new DOMParser();
	const doc = parser.parseFromString(pageData, 'text/html');
	console.log('Parsed document:', doc);
	
	// Extract content for LLM processing
	const extractedContent = extractContentForLLM(doc);
	
	// Store as const for further use
	const contentForLLM = extractedContent.fullText;
	
	// Comprehensive logging
	console.log('=== EXTRACTED CONTENT FOR LLM ===');
	console.log('Full text length:', contentForLLM.length);
	console.log('Content preview (first 500 chars):', contentForLLM.substring(0, 500) + '...');
	
	console.log('\n=== CONTENT BREAKDOWN ===');
	console.log('Metadata:', extractedContent.metadata);
	console.log('Headings found:', extractedContent.headings.length);
	console.log('Paragraphs found:', extractedContent.paragraphs.length);
	console.log('List items found:', extractedContent.lists.length);
	
	console.log('\n=== HEADINGS ===');
	extractedContent.headings.forEach((heading, index) => {
		console.log(`${index + 1}. [${heading.level.toUpperCase()}] ${heading.text}`);
	});
	
	console.log('\n=== SAMPLE PARAGRAPHS ===');
	extractedContent.paragraphs.slice(0, 3).forEach((paragraph, index) => {
		console.log(`${index + 1}. ${paragraph.substring(0, 100)}...`);
	});
	
	console.log('\n=== FULL CONTENT FOR LLM ===');
	console.log(contentForLLM);

	const API_KEY = "CCHomeMLRepo1";
	const DEV_URL = "https://cchome-dev.adobe.io/int/v1/models";

	const headers = {
		"content-type": "application/json",
		"x-api-key": API_KEY,
	};

	const requestBodyString = JSON.stringify({
		endpoint: 'content-tagging-v1',
		contentType: 'application/json',
		payload: {
			data: {
				text: contentForLLM,
				ID: '${org}/${repo}/${path}',
				product: 'Photoshop'
			}
		}
	})

	// Create the full request options
	const requestOptions = {
		method: "POST",
		headers,
		body: requestBodyString,
	};

	const res = await fetch(DEV_URL, requestOptions);

	const raw = await res.text().catch((textError) => {
		console.error("[AutoTagger v1] Failed to read response body:", textError);
		return "";
	});

	const json = raw ? JSON.parse(raw) : {};
	console.log("[AutoTagger v1] Parsed response keys", Object.keys(json ?? {}));

	console.log('json: ', json);
	
	const atV1Data = json.data;

	console.log('atV1Data: ', atV1Data);
	
	// Create UI elements to display the extracted tags
	createTagUI(atV1Data);

	// Original functionality preserved
	const metaBlock = doc.querySelector('.metadata');

	const tagsRow = getTags(metaBlock);

	const tagsValel = tagsRow.querySelectorAll('p')[1];

	tagsValel.textContent = 'Photoshop, Education, Generate stuff';
	
	const body = new FormData();

  const html = doc.body.outerHTML;
  const data = new Blob([html], { type: 'text/html' });
  body.append('data', data);

	const postOpts = {...opts, body, method: 'POST'};

	fetch(pagePath, postOpts);

	

}());