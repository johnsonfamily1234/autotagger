# Thread-Based Tag Curation Integration Guide

## Overview

This guide explains how to use thread-based curation with interrupts in the autotagger tool. This allows for interactive tag curation with search, add, and remove capabilities - all without a chat interface!

## What's New

Instead of one-way tag generation, you now have:

✅ **Interactive Tag Review** - View generated tags grouped by namespace
✅ **Tag Removal** - Click tags to select them for removal  
✅ **Tag Search** - Search for additional tags using OpenSearch
✅ **Tag Addition** - Add selected tags from search results
✅ **Final Submission** - Review and submit final curated tags
✅ **State Management** - All managed by LangGraph threads

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                    Franklin/AEM App                          │
│                  (autotagger tool)                           │
│                                                              │
│  1. Opens → Creates Thread                                  │
│  2. Sends content → Starts V2 Workflow                      │
│  3. Receives interrupt → Shows tag curation UI              │
│  4. User actions → Resume thread                            │
│  5. More interrupts → Search results, updated tags          │
│  6. Final submit → Complete workflow                        │
└──────────────────────┬───────────────────────────────────────┘
                       │
                       │ Plain JavaScript + fetch()
                       │ (No SDK, No webpack)
                       │
                       ↓
┌─────────────────────────────────────────────────────────────┐
│              LangGraph Server (localhost:2024)              │
│                                                              │
│  Thread Management:                                         │
│  - Creates threads                                          │
│  - Stores state across interactions                         │
│  - Handles interrupts                                       │
│  - Resumes on user actions                                  │
│                                                              │
│  Nodes:                                                     │
│  - setupCuration → Prepares V2 tags for curation           │
│  - reviewTags → interrupt() with tag suggestions           │
│  - searchTags → interrupt() with search results            │
│  - saveTags → Saves to S3 and completes                    │
└─────────────────────────────────────────────────────────────┘
```

## Files

### Core Implementation

1. **`thread-curation.js`** - Thread and UI management
   - `ThreadCurationSession` - Manages thread lifecycle
   - `TagCurationUI` - Renders curation interface

2. **`autotagger-with-threads.js`** - Integration example
   - Shows how to use thread curation in autotagger

### HTML Entry Point

3. **`autotagger.html`** - Update to use new script:
   ```html
   <script src="/tools/autotagger/autotagger-with-threads.js" type="module"></script>
   ```

## How It Works

### 1. Thread Creation

```javascript
const session = new ThreadCurationSession();
await session.createThread();
// Creates thread on LangGraph server
// Returns thread ID for all future interactions
```

### 2. Start V2 Workflow

```javascript
const result = await session.startV2Workflow(contentId, content);
// Sends content to LangGraph server
// Triggers V2 workflow → setupCuration → reviewTags
// reviewTags calls interrupt() - PAUSES here
// Returns interrupt data with tag suggestions
```

### 3. Display Curation Interface

```javascript
const ui = new TagCurationUI(container, session);
ui.displayCurationInterface(result.state);
// Shows tags grouped by namespace
// Each tag is a clickable button
// User can select tags for removal
// Search input at bottom
// Submit button when done
```

### 4. User Interactions

#### Remove Tags
```javascript
// User clicks tags to select them (toggles red)
// User clicks "Remove X Selected Tags" button
handleRemoveTags() {
  this.tags = this.tags.filter(tag => !this.selectedForRemoval.has(tag.tag_id));
  // Re-renders UI immediately (local state)
}
```

#### Search for Tags
```javascript
// User types search term and clicks "Search Tags"
async handleSearch() {
  const result = await this.session.resume({
    action: 'search',
    search_request: searchTerm,
    final_tags: this.tags
  });
  
  // Backend: reviewTags receives this, routes to searchTags
  // searchTags: Calls OpenSearch, then interrupt() with results
  // Returns to frontend with search results
  
  this.displaySearchResults(result.state);
  // Shows checkboxes for each search result
}
```

#### Add Tags from Search
```javascript
// User selects checkboxes and clicks "Add Selected Tags"
async handleAddTags(selectedTags) {
  const result = await this.session.resume({
    selected_tags: selectedTags
  });
  
  // Backend: searchTags receives this, adds to state
  // Routes back to reviewTags
  // reviewTags calls interrupt() again with UPDATED tag list
  
  this.displayCurationInterface(result.state);
  // Back to curation interface with added tags
}
```

#### Submit Final Tags
```javascript
// User clicks "Submit Final Tags"
async handleSubmit() {
  const result = await this.session.resume({
    action: 'submit',
    final_tags: this.tags,
    success: true
  });
  
  // Backend: reviewTags receives this, routes to saveTags
  // saveTags: Saves to S3, updates AirTable, completes workflow
  
  this.displaySuccess();
  // Shows success message
}
```

## Complete User Flow

```
1. User opens autotagger tool
   ↓
2. Frontend: Creates thread
   ↓
3. Frontend: Starts V2 workflow with content
   ↓
4. Backend: Generates tags, calls interrupt()
   ↓
5. Frontend: Receives interrupt, shows curation UI
   
   USER SEES: Tags grouped by namespace
   
   ┌─────────────────────────────────────┐
   │ TASKS (3 tags)                      │
   │  [Create PDF] [Edit] [Convert]     │
   │                                     │
   │ TOOLS & FEATURES (2 tags)           │
   │  [Acrobat] [Reader]                │
   │                                     │
   │ Search: [____________] [Search]    │
   │                                     │
   │ [Submit Final Tags (5)]            │
   └─────────────────────────────────────┘
   
6a. User clicks tags to remove (optional)
    ↓
    Tags turn red, local state updated
    ↓
    User clicks "Remove Selected Tags"
    ↓
    UI re-renders with remaining tags
    
6b. User searches for more tags (optional)
    ↓
    Frontend: resume({ action: 'search', search_request: 'email' })
    ↓
    Backend: searchTags calls OpenSearch, interrupt() with results
    ↓
    Frontend: Shows search results with checkboxes
    
    USER SEES: Search results
    
    ┌─────────────────────────────────────┐
    │ Search Results: "email"             │
    │                                     │
    │ [ ] Email encryption (topics) 95%  │
    │ [ ] Security settings (topics) 89% │
    │ [ ] Password protect (tasks) 87%   │
    │                                     │
    │ [Add Selected Tags] [Cancel]       │
    └─────────────────────────────────────┘
    
    User selects checkboxes
    ↓
    User clicks "Add Selected Tags"
    ↓
    Frontend: resume({ selected_tags: [...] })
    ↓
    Backend: Adds tags, routes back to reviewTags, interrupt()
    ↓
    Frontend: Back to curation UI with UPDATED tags
    
7. User clicks "Submit Final Tags"
   ↓
   Frontend: resume({ action: 'submit', final_tags: [...] })
   ↓
   Backend: saveTags saves to S3, completes workflow
   ↓
   Frontend: Shows success message
```

## API Reference

### ThreadCurationSession

```javascript
const session = new ThreadCurationSession();

// Create a new thread
await session.createThread();
// Returns: threadId (string)

// Start V2 workflow (will hit first interrupt)
await session.startV2Workflow(contentId, content);
// Returns: { status: 'interrupted', state: {...}, runId: '...' }

// Resume with user action
await session.resume(resumeData);
// Returns: { status: 'interrupted'|'success', state: {...}, runId: '...' }
```

### TagCurationUI

```javascript
const ui = new TagCurationUI(container, session);

// Display curation interface
ui.displayCurationInterface(interruptData);
// Shows: Tags grouped by namespace, search input, submit button

// Display search results
ui.displaySearchResults(interruptData);
// Shows: Search results with checkboxes

// Display success
ui.displaySuccess();
// Shows: Success message after submission
```

## Resume Data Formats

### Search for Tags
```javascript
{
  action: 'search',
  search_request: 'email security',
  final_tags: [...current tags...]
}
```

### Add Tags from Search
```javascript
{
  selected_tags: [
    { namespace: 'topics', tag_id: '123', tag_name: 'Email encryption' },
    { namespace: 'topics', tag_id: '456', tag_name: 'Security settings' }
  ]
}
```

### Submit Final Tags
```javascript
{
  action: 'submit',
  final_tags: [...all curated tags...],
  success: true
}
```

## Interrupt Data Formats

### Curation Interrupt (reviewTags)
```javascript
{
  curationTags: [
    { namespace: 'tasks', tag_id: '123', tag_name: 'Create PDF', confidence_score: 0.95 },
    { namespace: 'tools_features', tag_id: '456', tag_name: 'Acrobat', confidence_score: 0.88 }
  ],
  curationMeta: {
    aem_id: 'acrobat/tutorial/example',
    product: 'acrobat',
    text: '...',
    raw_autotagger_response: {...}
  }
}
```

### Search Results Interrupt (searchTags)
```javascript
{
  curationSearchResults: [
    { namespace: 'topics', tag_id: '789', tag_name: 'Email encryption', confidence_score: 0.95 },
    { namespace: 'topics', tag_id: '890', tag_name: 'Security settings', confidence_score: 0.89 }
  ],
  curationSearchTerm: 'email security'
}
```

## Integration Steps

### Step 1: Add Files to Project

```
autotagger/tools/autotagger/
├── autotagger.html          (update script src)
├── thread-curation.js       (new - thread management)
└── autotagger-with-threads.js (new - integration)
```

### Step 2: Update HTML

```html
<!DOCTYPE html>
<html>
  <head>
    <title>AutoTagger</title>
    <meta name="viewport" content="width=device-width, initial-scale=1"/>
    <script src="https://da.live/nx/utils/sdk.js" type="module"></script>
    <!-- Use new thread-based version -->
    <script src="/tools/autotagger/autotagger-with-threads.js" type="module"></script>
  </head>
  <body></body>
</html>
```

### Step 3: Test Locally

```bash
# Terminal 1: Start LangGraph server
cd c:\repos\autotagger-v2-poc
npx @langchain/langgraph-cli dev

# Terminal 2: Test autotagger
# Open in browser with DA App SDK
```

### Step 4: Verify Flow

1. ✅ Tool opens → thread created
2. ✅ Tags displayed in curation UI
3. ✅ Can click tags to select/deselect for removal
4. ✅ Can search for additional tags
5. ✅ Can add tags from search results
6. ✅ Can submit final tags
7. ✅ Success message displayed

## Benefits

### Before (Stateless)
- Generate tags once
- Display results
- Done - no interaction

### After (Thread-Based)
- Generate tags
- Interactive curation
  - Remove unwanted tags
  - Search for more tags
  - Add relevant tags
  - Review final set
- Submit curated tags
- State managed by backend

## Troubleshooting

### Issue: "Failed to create thread"
**Solution:** Make sure LangGraph server is running at `http://localhost:2024`

### Issue: "Timeout waiting for interrupt"
**Solution:** 
- Check LangGraph server logs
- Verify `v2ResultsParam: 'curate'` is set in config
- Ensure `reviewTags` node is in the graph

### Issue: Search returns no results
**Solution:**
- Check OpenSearch is configured
- Verify search term is not empty
- Check backend logs for search errors

### Issue: Tags don't update after search
**Solution:**
- Verify `searchTags` node routes back to `reviewTags`
- Check that `selected_tags` are being added to state
- Look for errors in resume call

## Advanced: Customization

### Custom UI Styling

Modify `TagCurationUI.displayCurationInterface()` to match your brand:

```javascript
const button = document.createElement('button');
button.style.cssText = `
  padding: 8px 16px;
  border: 2px solid #YOUR_COLOR;
  background: #YOUR_BG;
  // ...customize as needed
`;
```

### Custom Tag Namespaces

Update `formatNamespace()` to handle custom namespaces:

```javascript
formatNamespace(namespace) {
  const customNames = {
    'my_custom_namespace': 'My Custom Tags',
    'another_namespace': 'Another Category'
  };
  
  return customNames[namespace] || 
         namespace.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase());
}
```

### Custom Workflow Configuration

Modify `startV2Workflow()` to add custom config:

```javascript
config: {
  configurable: {
    workflowPath: 'autotaggerv2',
    autotaggerV2ContentId: contentId,
    v2ResultsParam: 'curate',
    rawContent: content,
    // Add your custom config here
    customOption: 'value'
  }
}
```

## Next Steps

1. ✅ Test with real content
2. ✅ Gather user feedback
3. ✅ Iterate on UI/UX
4. ✅ Add analytics tracking
5. ✅ Deploy to production

## Support

- Backend nodes: `c:/repos/autotagger-v2-poc/src/nodes/curationNodes.ts`
- Thread docs: `c:/repos/autotagger-v2-poc/docs/THREAD-BASED-CURATION.md`
- Demo: `c:/repos/autotagger-v2-poc/test-thread-curation-demo.js`

---

**Remember**: Threads are NOT just for chat! This is a perfect example of using threads for a structured, interactive workflow without any chat UI.

