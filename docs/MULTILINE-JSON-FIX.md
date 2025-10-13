# Multi-Line JSON SSE Fix

## The Real Problem

The LangGraph server sends **Server-Sent Events (SSE)** with **multi-line JSON** - meaning a single JSON object is split across multiple lines with pretty formatting.

### What We Were Seeing

```
event: metadata
data: {
data:   "run_id": "7c1fe8da-e068-4f76-8253-1274f4ab75a8",
data:   "attempt": 1
data: }

event: values
data: {
data:   "messages": [
data:     {
data:       "content": "Process this content for tagging",
data:       "type": "human"
data:     }
data:   ],
data:   "workflowPath": "raw_content"
data: }
```

Each `data:` line contains a **fragment** of a JSON object, not a complete object!

### Why Our Original Code Failed

We were trying to parse each `data:` line individually:
```javascript
// ❌ WRONG: Tried to parse each line as complete JSON
const jsonLine = line.substring(5).trim(); // "{"
const chunk = JSON.parse(jsonLine);        // Error: incomplete JSON!
```

This failed because:
- `data: {` is not valid JSON (just an opening brace)
- `data:   "messages": [` is not valid JSON (property without object wrapper)
- `data: }` is not valid JSON (just a closing brace)

## The Solution

We need to **accumulate** all `data:` lines between `event:` markers, then parse the combined string:

```javascript
// ✅ CORRECT: Accumulate lines until we have complete JSON
let currentEvent = null;
let currentDataLines = [];

// When we see "event: values"
currentEvent = "values";
currentDataLines = [];

// Collect all data lines
currentDataLines.push("{");
currentDataLines.push("  \"messages\": [");
currentDataLines.push("    { ... }");
currentDataLines.push("  ]");
currentDataLines.push("}");

// On empty line (event boundary), combine and parse
const jsonString = currentDataLines.join('\n');
const data = JSON.parse(jsonString); // ✅ Valid JSON!
```

## The SSE Format

Server-Sent Events use this structure:

```
event: <event-type>
data: <line 1>
data: <line 2>
data: <line 3>
<blank line>

event: <next-event-type>
data: <line 1>
<blank line>
```

Key rules:
1. **`event:` line** sets the event type
2. **`data:` lines** accumulate the payload
3. **Empty line** signals the end of an event
4. The payload can span multiple `data:` lines

## Changes Made

### Before (Incorrect)
```javascript
for (const line of lines) {
  let jsonLine = line.trim();
  if (jsonLine.startsWith('data:')) {
    jsonLine = jsonLine.substring(5).trim();
  }
  
  // ❌ Try to parse incomplete JSON fragments
  const chunk = JSON.parse(jsonLine);
}
```

### After (Correct)
```javascript
let currentEvent = null;
let currentDataLines = [];

for (const line of lines) {
  const trimmed = line.trim();
  
  // Empty line = end of event
  if (!trimmed) {
    if (currentEvent && currentDataLines.length > 0) {
      // ✅ Combine all lines and parse complete JSON
      const jsonString = currentDataLines.join('\n');
      const data = JSON.parse(jsonString);
      
      onUpdate({ event: currentEvent, data });
      lastState = data;
    }
    currentEvent = null;
    currentDataLines = [];
    continue;
  }
  
  // Capture event type
  if (trimmed.startsWith('event:')) {
    currentEvent = trimmed.substring(6).trim();
    currentDataLines = [];
    continue;
  }
  
  // Accumulate data lines
  if (trimmed.startsWith('data:')) {
    const dataContent = trimmed.substring(5).trim();
    if (dataContent && dataContent !== '[DONE]') {
      currentDataLines.push(dataContent);
    }
    continue;
  }
}
```

## Expected Results

Now you should see:
```
✅ Parsed metadata event: { run_id: "...", attempt: 1 }
✅ Parsed values event: { messages: [...], workflowPath: "raw_content", ... }
✅ Parsed values event: { messages: [...], finalTagSuggestions: {...}, ... }
```

Instead of hundreds of:
```
❌ Parse error: Unexpected token 'e', "event: metadata" is not valid JSON
❌ Parse error: Expected property name or '}' in JSON at position 1
```

## Why This Matters

The multi-line format is actually helpful because:
1. **Human-readable**: Easy to debug in network tab
2. **Streaming-friendly**: Can send large objects progressively
3. **Standard SSE**: Follows the Server-Sent Events specification

Our code now properly handles this standard format.

## Testing

1. Refresh the autotagger page
2. Run the autotagger
3. Check console - you should see:
   - ✅ Clean "Parsed X event" messages
   - No more ❌ parse errors
   - Actual data structures logged
   - Progress updates in the UI

## Files Modified

- `autotagger.js` (lines 459-548): Completely rewrote SSE parsing logic to handle multi-line JSON

