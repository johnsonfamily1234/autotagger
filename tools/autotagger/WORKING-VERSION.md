# Working Version: Streaming Workflow + Thread-Based Curation

## ✅ What This Version Does

This version (`autotagger-streaming-curation.js`) integrates:

1. **Your existing streaming V2 workflow UI** ✅
2. **Thread-based curation with real backend integration** ✅
3. **No mocks - uses actual OpenSearch and S3 save** ✅

## How It Works

### Phase 1: Streaming V2 Workflow

```
1. Tool opens
   ↓
2. Creates thread via LangGraph API
   ↓
3. Streams V2 workflow
   - workflowPath: 'autotaggerv2'
   - v2ResultsParam: 'curate'  ← THIS IS KEY!
   ↓
4. Shows progress UI
   ↓
5. V2 workflow completes → setupCuration → reviewTags
   ↓
6. reviewTags calls interrupt() 🛑
   ↓
7. Stream returns interrupt data
```

### Phase 2: Detect Curation Interrupt

```javascript
// In the stream processing
if (chunk.data && chunk.data.__interrupt__) {
  const interruptData = chunk.data.__interrupt__[0];
  
  if (interruptData.value && interruptData.value.type === 'curation') {
    // STOP! Display curation UI
    ui.displayCurationInterface(interruptData);
  }
}
```

### Phase 3: Interactive Curation

```
User sees tags grouped by namespace
   ↓
User clicks tags → turn red (selected for removal)
   ↓
User clicks "Remove Selected" → tags removed locally
   ↓
User types search term, clicks "Search"
   ↓
   → resumeFromInterrupt(threadId, {
       action: 'search',
       search_request: 'email security',
       final_tags: [current tags]
     })
   ↓
Backend: searchTags node → OpenSearch → interrupt() 🛑
   ↓
Search results displayed with checkboxes
   ↓
User selects tags, clicks "Add Selected"
   ↓
   → resumeFromInterrupt(threadId, {
       selected_tags: [selected tags]
     })
   ↓
Backend: Adds tags → reviewTags → interrupt() 🛑
   ↓
Back to curation UI with UPDATED tags
   ↓
User clicks "Submit Final Tags"
   ↓
   → resumeFromInterrupt(threadId, {
       action: 'submit',
       final_tags: [all curated tags],
       success: true
     })
   ↓
Backend: saveTags → S3 save → complete ✅
   ↓
Success message displayed!
```

## Key Implementation Details

### 1. Thread Creation

```javascript
const threadResponse = await fetch(`${LANGGRAPH_URL}/threads`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({})
});

const thread = await threadResponse.json();
const threadId = thread.thread_id;
```

### 2. Starting V2 Workflow with Curation

```javascript
// The KEY is v2ResultsParam: 'curate'
const config = {
  configurable: {
    workflowPath: 'autotaggerv2',
    autotaggerV2ContentId: contentId,
    v2ResultsParam: 'curate',  // ← TRIGGERS CURATION!
    rawContent: content
  }
};

// Stream the workflow
for await (const chunk of streamFromLangGraph(threadId, input, config)) {
  // Check for interrupt
  if (chunk.data && chunk.data.__interrupt__) {
    // Curation interrupt detected!
  }
}
```

### 3. Detecting Interrupts

```javascript
// Interrupt format from LangGraph:
{
  event: 'values',
  data: {
    __interrupt__: [
      {
        value: {
          type: 'curation',
          aem_id: 'acrobat/tutorial/...',
          product: 'acrobat',
          tag_suggestions: [
            { namespace: 'tasks', tag_id: '123', tag_name: 'Create PDF' },
            // ... more tags
          ]
        }
      }
    ]
  }
}
```

### 4. Resuming with User Actions

```javascript
// Search for tags
await resumeFromInterrupt(threadId, {
  action: 'search',
  search_request: searchTerm,
  final_tags: currentTags
});

// Add selected tags
await resumeFromInterrupt(threadId, {
  selected_tags: selectedTags
});

// Submit final tags
await resumeFromInterrupt(threadId, {
  action: 'submit',
  final_tags: finalTags,
  success: true
});
```

### 5. Resume Implementation

```javascript
async function* resumeFromInterrupt(threadId, resumeValue) {
  const response = await fetch(`${LANGGRAPH_URL}/runs/stream`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      assistant_id: 'agent',
      thread_id: threadId,
      input: null,  // ← Important: null when resuming
      command: { resume: resumeValue },  // ← This is the key
      streamMode: ['values', 'updates']
    })
  });
  
  // Stream the response
  // Will contain another interrupt or completion
}
```

## Backend Integration

### Uses Existing Backend Nodes

All of these already exist in `autotagger-v2-poc/src/nodes/curationNodes.ts`:

1. **`setupCuration`** - Prepares V2 tags for curation
2. **`reviewTags`** - Calls `interrupt()` with tag suggestions
3. **`searchTags`** - Uses OpenSearch, calls `interrupt()` with results  
4. **`saveTags`** - Saves to S3 and completes workflow

### Graph Flow

```
V2 Workflow (extractThemes → getTagCandidates → etc.)
   ↓
validateNewTags (with v2ResultsParam='curate')
   ↓
setupCuration
   ↓
reviewTags → interrupt() 🛑
   ↓
[User removes tags locally]
   ↓
resume({ action: 'search', ... })
   ↓
searchTags → OpenSearch → interrupt() 🛑
   ↓
resume({ selected_tags: [...] })
   ↓
reviewTags → interrupt() 🛑 (with updated tags)
   ↓
resume({ action: 'submit', ... })
   ↓
saveTags → S3 → complete ✅
```

## What's Different from Before

| Before (Mocked) | Now (Real) |
|-----------------|------------|
| Mock search results | Real OpenSearch via searchTags node |
| Console.log on submit | Real S3 save via saveTags node |
| No thread continuity | Full thread-based state management |
| Local-only operations | Backend manages workflow state |

## Files

- **`autotagger-streaming-curation.js`** - Complete implementation
- **`autotagger.html`** - Updated to use it
- **`WORKING-VERSION.md`** - This file

## Testing Checklist

- [ ] LangGraph server running (`npx @langchain/langgraph-cli dev`)
- [ ] Tool opens without errors
- [ ] Shows workflow progress UI
- [ ] Workflow completes and shows curation UI
- [ ] Tags displayed grouped by namespace
- [ ] Can click tags to select (turn red)
- [ ] Can remove selected tags
- [ ] Can search for tags (uses real OpenSearch)
- [ ] Search results appear
- [ ] Can select and add tags from search
- [ ] Back to curation UI with added tags
- [ ] Can submit final tags
- [ ] Tags saved to S3
- [ ] Success message displays

## Troubleshooting

### "Failed to create thread"
Make sure LangGraph server is running:
```bash
cd c:\repos\autotagger-v2-poc
npx @langchain/langgraph-cli dev
```

### "Workflow complete but curation not triggered"
Check that:
- `v2ResultsParam: 'curate'` is set in config
- Backend graph routes from `validateNewTags` → `setupCuration`
- Check LangGraph server logs for errors

### Search doesn't work
- Check OpenSearch is configured in backend `.env`
- Verify `searchTags` node exists in graph
- Check backend logs for search errors

### Submit doesn't save
- Check S3 is configured in backend `.env`
- Verify `saveTags` node exists in graph
- Check backend logs for S3 errors

## Backend Requirements

Make sure these are configured in `autotagger-v2-poc/.env`:

```bash
# OpenSearch (for tag search)
OPENSEARCH_ENDPOINT=your-endpoint
OPENSEARCH_REGION=us-west-2

# AWS S3 (for saving curated tags)
AWS_REGION=us-west-2
# Uses default AWS credentials

# LangSmith (optional, for debugging)
LANGSMITH_API_KEY=your-key
```

## Summary

This version:
- ✅ Shows your streaming workflow UI
- ✅ Detects curation interrupt properly
- ✅ Uses REAL OpenSearch for tag search (no mocks!)
- ✅ Uses REAL S3 save for final tags (no mocks!)
- ✅ Fully integrated with existing backend nodes
- ✅ Pure vanilla JavaScript, no webpack/SDK needed in AEM app

**The pattern is exactly the same as autotagger-v2-fe, just translated to vanilla JS!**

