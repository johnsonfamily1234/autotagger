# Simplified Approach - Back to Basics

## What I Did

You were right - I overcomplicated it. I went back to the **original working autotagger.js** and made **minimal changes**:

1. ✅ Create a real thread (instead of string ID)
2. ✅ Use original V2 workflow (workflowPath: 'raw_content', with actual content)
3. ✅ After workflow completes, trigger curation
4. ✅ Handle curation interrupts

**Everything else stays the same as the original working version.**

## The Flow

```
1. Tool opens
   ↓
2. Create thread via API ← NEW (one line)
   ↓
3. Stream V2 workflow ← ORIGINAL (kept as is!)
   - workflowPath: 'raw_content'
   - content: actual extracted content text
   - Shows workflow progress UI
   ↓
4. V2 workflow completes
   ↓
5. Trigger curation ← NEW (one call)
   - Send message: "Curate existing tags for {aemId}"
   ↓
6. Detect curation interrupt ← NEW
   ↓
7. Show curation UI ← NEW
   ↓
8. User interacts (search/add/remove/submit) ← NEW
```

## What's Kept from Original

```javascript
// KEPT: Original thread creation approach (just made it real)
const threadId = await createThread(); // Was: `autotagger-${org}-${repo}-${Date.now()}`

// KEPT: Original streaming config
const requestBody = {
  assistant_id: 'agent',
  thread_id: threadId,
  input: {
    messages: [{
      role: 'user',
      content: 'Process this content for tagging',
    }],
  },
  config: {
    configurable: {
      thread_id: threadId,
      workflowPath: 'raw_content',  // ← KEPT!
      content,                       // ← KEPT! (actual content text)
      title,                         // ← KEPT!
      responseFormat: 'json',
    },
  },
  streamMode: ['values', 'updates'],
};

// KEPT: Original streaming function
await streamTagsFromLangGraph(
  threadId,
  contentForLLM,  // ← KEPT! (actual content)
  documentTitle,
  onUpdate,       // ← KEPT!
  onComplete,     // ← Modified to add curation
  onError         // ← KEPT!
);
```

## What's New (Minimal Additions)

### 1. Create Thread (1 function)
```javascript
async function createThread() {
  const response = await fetch(`${LANGGRAPH_URL}/threads`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({})
  });
  return (await response.json()).thread_id;
}
```

### 2. Trigger Curation (1 function)
```javascript
async function triggerCuration(threadId, aemId, product) {
  return await fetch(`${LANGGRAPH_URL}/runs/stream`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      assistant_id: 'agent',
      thread_id: threadId,
      input: {
        messages: [{
          role: 'user',
          content: `Curate existing tags for ${aemId}`
        }]
      },
      streamMode: ['values', 'updates']
    })
  });
}
```

### 3. Process Interrupt (1 function)
```javascript
async function processStreamForInterrupt(response) {
  // Read stream, detect __interrupt__ in data
  // Return { hasInterrupt: true/false, data: ... }
}
```

### 4. Resume (1 function)
```javascript
async function resumeFromInterrupt(threadId, resumeValue) {
  return await fetch(`${LANGGRAPH_URL}/runs/stream`, {
    method: 'POST',
    body: JSON.stringify({
      assistant_id: 'agent',
      thread_id: threadId,
      input: null,
      command: { resume: resumeValue },
      streamMode: ['values', 'updates']
    })
  });
}
```

### 5. Curation UI (1 function)
```javascript
function createCurationUI(container, threadId, curationData) {
  // Displays tags grouped by namespace
  // Handles remove, search, add, submit
}
```

## No Mocks - Real Integration

- ✅ Search uses real OpenSearch (via resumeFromInterrupt → searchTags node)
- ✅ Submit uses real S3 save (via resumeFromInterrupt → saveTags node)
- ✅ Same thread throughout entire flow
- ✅ Uses existing backend nodes (no changes needed)

## Test It

1. **Start LangGraph server:**
   ```bash
   cd c:\repos\autotagger-v2-poc
   npx @langchain/langgraph-cli dev
   ```

2. **Open autotagger tool** in DA environment

3. **Should see:**
   - Workflow progress (original UI)
   - Workflow completes
   - Curation UI appears
   - All interactions work (search, add, remove, submit)

## Why This is Better

| Before (My Overcomplicated Version) | Now (Simple) |
|-------------------------------------|--------------|
| Changed workflow path | Kept original 'raw_content' |
| Changed config structure | Kept original config |
| Removed working streaming | Kept original streaming |
| Added complex thread management | Minimal thread creation |
| **Result: Didn't work** | **Result: Should work!** |

## The Key Changes

**File: `autotagger-simple-curation.js`**

1. Line ~90: `const threadId = await createThread();` (instead of string generation)
2. Line ~220: After V2 completes, call `triggerCuration()`
3. Added 4 small helper functions for curation
4. Everything else is the same as original!

---

**This should work because it keeps your original working V2 workflow intact and just adds curation on top!**

