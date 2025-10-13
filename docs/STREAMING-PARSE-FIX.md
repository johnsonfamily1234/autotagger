# Streaming Parse Fix

## The Problem

You were getting **"Failed to parse streaming chunk"** warnings repeatedly. This wasn't a thread creation issue - it was a **chunk parsing issue**.

## Root Cause

The streaming response parser had three issues:

### 1. **Not Handling SSE Format**
LangGraph might send responses in **Server-Sent Events (SSE)** format, which prefixes each line with `data: `. The parser was trying to parse these lines as plain JSON, which fails.

**Example of what was failing:**
```
data: {"event": "metadata", "data": {...}}
```

The parser tried to do `JSON.parse('data: {...}')` which is invalid JSON.

### 2. **Not Skipping Empty Lines and Comments**
SSE format includes:
- Empty lines between events
- Comment lines starting with `:`
- Keep-alive messages like `[DONE]`

The parser was trying to parse these as JSON, causing warnings.

### 3. **Not Extracting State Correctly**
The final state wasn't being extracted from the correct location in the chunk structure. LangGraph chunks have this structure:
```javascript
{
  event: 'values',  // or 'updates', 'metadata'
  data: {
    // This is the actual state!
    finalTagSuggestions: {...}
  }
}
```

We were storing `chunk` as the last state, but should have been extracting `chunk.data`.

## The Fix

### Fix 1: Handle SSE Format

```javascript
// Remove SSE "data: " prefix if present
let jsonLine = line;
if (line.startsWith('data: ')) {
  jsonLine = line.substring(6);  // Remove 'data: ' prefix
}
```

### Fix 2: Skip Non-JSON Lines

```javascript
// Skip SSE comments and keep-alive messages
if (jsonLine.startsWith(':') || jsonLine === '[DONE]') {
  continue;  // Skip these lines
}

// Skip empty lines
if (!line.trim()) {
  continue;
}
```

### Fix 3: Extract State from `chunk.data`

```javascript
if (chunk && typeof chunk === 'object') {
  // LangGraph chunks have structure like: { event: 'values', data: {...} }
  if (chunk.data && typeof chunk.data === 'object') {
    lastState = chunk.data;  // ✅ Extract from data property
  } else {
    lastState = chunk;
  }
}
```

### Fix 4: Better Final State Extraction

Updated `extractTagsFromLangGraphResponse()` to look for `finalTagSuggestions` in multiple possible locations:

```javascript
let finalSuggestions = null;

// Option 1: Direct property (stateless run)
if (lgData.finalTagSuggestions) {
  finalSuggestions = lgData.finalTagSuggestions;
}
// Option 2: Nested in messages array (streaming with state)
else if (lgData.messages && Array.isArray(lgData.messages)) {
  const lastMessage = lgData.messages[lgData.messages.length - 1];
  if (lastMessage && lastMessage.content) {
    try {
      const parsed = JSON.parse(lastMessage.content);
      finalSuggestions = parsed.finalTagSuggestions || parsed;
    } catch (e) {
      // Not JSON
    }
  }
}
// Option 3: In a state property
else if (lgData.state && lgData.state.finalTagSuggestions) {
  finalSuggestions = lgData.state.finalTagSuggestions;
}
// Option 4: The whole object might be the suggestions
else if (lgData.experience_level || lgData.topics || lgData.tasks) {
  finalSuggestions = lgData;
}
```

## What Changed in the Code

### File: `autotagger.js`

**1. Lines 456-504: Updated Stream Parser**
- Added SSE `data:` prefix removal
- Added checks for empty lines
- Added checks for SSE comments (`:`)
- Added checks for `[DONE]` marker
- Extract state from `chunk.data` instead of `chunk`
- Better error logging with the actual problematic line

**2. Lines 280-365: Enhanced Tag Extraction**
- Try multiple locations for `finalTagSuggestions`
- Handle different response structures (stateless vs streaming)
- Better logging to see what structure we actually received
- More robust tag extraction from arrays

## Expected Behavior After Fix

### ✅ What You SHOULD See Now

**Console Output:**
```javascript
🌊 Starting stream with thread: autotagger-org-repo-timestamp
🌊 Stream chunk: { event: 'metadata', data: {...} }
🌊 Stream chunk: { event: 'updates', data: { nodeName: {...} } }
🌊 Stream chunk: { event: 'values', data: { finalTagSuggestions: {...} } }
🌊 Stream complete
=== EXTRACTING TAGS FROM LANGGRAPH RESPONSE ===
Final state structure: { finalTagSuggestions: {...} }
✅ Found finalTagSuggestions: {...}
✅ Extracted tag data: { experience_level: [...], topics: [...], ... }
```

**No More Warnings:**
- ❌ No more "Failed to parse streaming chunk" warnings
- ❌ No more JSON parse errors
- ❌ No more "Warning: no final state received"

**UI:**
- Progress bar updates as chunks arrive
- Workflow steps show properly
- Final tags display correctly

### ❌ What You Should NOT See

- No parsing errors (unless the server sends truly invalid data)
- No empty line parsing attempts
- No `data:` prefix in error messages

## How to Test

1. **Clear browser cache** and **reload the extension**
2. **Open DevTools Console** (F12)
3. **Load a GitHub page** with content
4. **Run the AutoTagger extension**

### Look For:

**✅ Clean console output:**
- Each chunk should parse successfully
- You should see chunk structures like `{ event: '...', data: {...} }`
- No "Failed to parse" warnings

**✅ Final state extraction:**
- Should see "=== EXTRACTING TAGS FROM LANGGRAPH RESPONSE ==="
- Should see the full final state structure
- Should see "✅ Found finalTagSuggestions"
- Should see "✅ Extracted tag data"

**✅ Tags display:**
- Tags should appear in the UI after streaming completes
- Should see actual tag names, not empty arrays

## Debugging Tips

If you still see parsing errors:

### 1. Check What Format the Server Sends

Add this temporary logging to see raw chunks:

```javascript
// In streamTagsFromLangGraph, before JSON.parse():
console.log('Raw line before parsing:', line);
console.log('After SSE cleanup:', jsonLine);
```

### 2. Check the Final State Structure

The enhanced logging now shows:
```javascript
console.log('Final state structure:', JSON.stringify(lgData, null, 2));
```

This will tell you exactly what structure your server is returning.

### 3. Common Response Structures

**Stateless (`/runs/wait`):**
```json
{
  "finalTagSuggestions": {
    "experience_level": ["intermediate"],
    "topics": [...],
    ...
  }
}
```

**Streaming (`/runs/stream`) - Final Chunk:**
```json
{
  "event": "values",
  "data": {
    "finalTagSuggestions": {
      "experience_level": ["intermediate"],
      "topics": [...],
      ...
    }
  }
}
```

**With Messages:**
```json
{
  "messages": [
    {
      "role": "assistant",
      "content": "{\"finalTagSuggestions\": {...}}"
    }
  ]
}
```

## If You Still Have Issues

1. **Copy the full console output** - especially the "Final state structure" log
2. **Check the Network tab** - look at the actual response from `/runs/stream`
3. **Verify your LangGraph server** is returning the expected format
4. **Check if `finalTagSuggestions` exists** in the response

The enhanced logging will now show you exactly what structure is coming back, making it much easier to debug.

## Summary

**Problem:** Parsing errors on streaming chunks

**Root Causes:**
1. Not handling SSE `data:` prefix
2. Trying to parse empty lines and comments
3. Not extracting state from the correct location in chunks

**Solutions:**
1. ✅ Strip SSE prefixes
2. ✅ Skip empty lines and comments
3. ✅ Extract from `chunk.data`
4. ✅ Enhanced final state extraction with multiple fallbacks
5. ✅ Better logging for debugging

**Result:** Clean streaming with no parse warnings! 🎉

