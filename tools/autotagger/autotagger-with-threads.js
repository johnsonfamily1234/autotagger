// Import SDK
// eslint-disable-next-line import/no-unresolved
import DA_SDK from 'https://da.live/nx/utils/sdk.js';

// Import thread curation module
import { ThreadCurationSession, TagCurationUI } from './thread-curation.js';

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
 * @param {Document} doc - The parsed HTML document
 * @returns {Object} - Object containing extracted text and metadata
 */
function extractContentForLLM(doc) {
  // Elements to exclude from content extraction
  const excludeSelectors = [
    'header', 'nav', 'footer', 'aside',
    '.header', '.nav', '.footer', '.sidebar',
    'script', 'style', 'noscript',
    '[role="navigation"]', '[role="banner"]', '[role="contentinfo"]',
  ];

  // Primary content containers to prioritize
  const contentSelectors = [
    'main', 'article', '.content', '.main-content',
    '[role="main"]', '[role="article"]',
  ];

  // Try to find primary content container
  const contentContainer = contentSelectors
    .map((selector) => doc.querySelector(selector))
    .find((element) => element) || doc.body;

  // Clone the container to avoid modifying original
  const workingContainer = contentContainer.cloneNode(true);

  // Remove excluded elements
  excludeSelectors.forEach((selector) => {
    const elementsToRemove = workingContainer.querySelectorAll(selector);
    elementsToRemove.forEach((el) => el.remove());
  });

  // Extract text content with some structure preservation
  const extractedContent = {
    fullText: '',
    metadata: extractMetadata(doc),
  };

  // Create full text representation optimized for LLM
  const fullTextParts = [];

  // Add metadata context
  if (Object.keys(extractedContent.metadata).length > 0) {
    fullTextParts.push('*DOCUMENT METADATA*');
    Object.entries(extractedContent.metadata).forEach(([key, value]) => {
      fullTextParts.push(`${key}: ${value}`);
    });
    fullTextParts.push('');
  }

  // Add main content
  fullTextParts.push('*MAIN CONTENT*');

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
 * Main initialization function
 */
(async function init() {
  const { context, token } = await DA_SDK;
  console.log('DA Context:', context);

  const { org, repo, path } = context;

  const pagePath = `https://admin.da.live/source/${org}/${repo}/${path}.html`;
  const opts = { headers: { Authorization: `Bearer ${token}` } };

  // Fetch page content
  const page = await fetch(pagePath, opts);
  const pageData = await page.text();

  // Parse document
  const parser = new DOMParser();
  const doc = parser.parseFromString(pageData, 'text/html');

  // Extract content for LLM processing
  const extractedContent = extractContentForLLM(doc);
  const contentForLLM = extractedContent.fullText;
  const contentId = `${org}/${repo}/${path}`;

  console.log('*EXTRACTED CONTENT FOR LLM*');
  console.log('Content ID:', contentId);
  console.log('Full text length:', contentForLLM.length);

  // Create UI container
  const uiContainer = document.createElement('div');
  uiContainer.id = 'autotagger-ui';
  document.body.appendChild(uiContainer);

  // Show loading message
  uiContainer.innerHTML = `
    <div style="padding: 40px; text-align: center; font-family: Arial, sans-serif;">
      <h1 style="color: #0066cc;">AutoTagger V2 - Thread-Based Curation</h1>
      <p style="font-size: 18px; color: #666;">Initializing workflow...</p>
      <div style="margin: 30px auto; width: 50px; height: 50px; border: 4px solid #f3f3f3; border-top: 4px solid #0066cc; border-radius: 50%; animation: spin 1s linear infinite;"></div>
      <style>
        @keyframes spin {
          0% { transform: rotate(0deg); }
          100% { transform: rotate(360deg); }
        }
      </style>
    </div>
  `;

  try {
    // ========================================================================
    // STEP 1: Create Thread
    // ========================================================================
    console.log('\n=== STEP 1: CREATE THREAD ===');
    const session = new ThreadCurationSession();
    await session.createThread();

    // ========================================================================
    // STEP 2: Start V2 Workflow
    // ========================================================================
    console.log('\n=== STEP 2: START V2 WORKFLOW ===');
    const result = await session.startV2Workflow(contentId, contentForLLM);

    if (result.status === 'interrupted') {
      // ========================================================================
      // STEP 3: Display Curation Interface (First Interrupt)
      // ========================================================================
      console.log('\n=== STEP 3: DISPLAY CURATION INTERFACE ===');
      const ui = new TagCurationUI(uiContainer, session);

      if (result.state.curationTags) {
        // Show curation interface
        ui.displayCurationInterface(result.state);
      } else {
        throw new Error('No curation data in interrupt');
      }

      // From here, the UI handles all user interactions:
      // - User can remove tags (handled in UI)
      // - User can search for tags → calls session.resume() → shows search results
      // - User selects tags from search → calls session.resume() → back to curation
      // - User submits → calls session.resume() → shows success message

    } else if (result.status === 'success') {
      // Workflow completed without curation (shouldn't happen with v2ResultsParam='curate')
      uiContainer.innerHTML = `
        <div style="padding: 40px; text-align: center;">
          <h1 style="color: #28a745;">Workflow Complete!</h1>
          <p>Tags were generated but curation was not triggered.</p>
        </div>
      `;
    } else {
      throw new Error(`Unexpected status: ${result.status}`);
    }

  } catch (error) {
    console.error('*AUTOTAGGER ERROR*', error);

    // Show error in UI
    uiContainer.innerHTML = `
      <div style="padding: 40px; font-family: Arial, sans-serif;">
        <div style="background: #ffebee; border: 2px solid #c62828; border-radius: 8px; padding: 20px;">
          <h2 style="color: #c62828; margin-top: 0;">AutoTagger Error</h2>
          <p><strong>Failed to initialize thread-based curation.</strong></p>
          <p>Make sure the LangGraph server is running at http://localhost:2024</p>
          <p style="font-family: monospace; background: #f5f5f5; padding: 10px; border-radius: 4px;">
            Error: ${error.message}
          </p>
        </div>
      </div>
    `;
  }
}());

