# Enhanced Streaming Diagnostics

## What Changed

The streaming chunk parser in `autotagger.js` has been enhanced with detailed diagnostic logging to help understand exactly what format the LangGraph server is sending.

## New Diagnostic Logs

When you run the autotagger now, you'll see much more detailed console output:

### 1. **Raw Line Inspection**
```
🔍 Raw line: "data: {\"event\":\"values\",\"data\":{...}}"
```
This shows the exact string received from the server, including any SSE prefixes.

### 2. **Line Processing Steps**
```
⏭️ Skipping line (comment/done/empty)
```
Shows when lines are intentionally skipped (empty lines, comments, [DONE] markers).

### 3. **Successful Parsing**
```
✅ Parsed chunk: { event: 'values', data: {...} }
```
Shows successfully parsed JSON chunks.

### 4. **Parse Errors (Enhanced)**
```
❌ Parse error: Unexpected token...
❌ Problematic line: "malformed json here"
❌ Line length: 50
❌ First 100 chars: malformed json here
```
Shows detailed information about any lines that fail to parse.

## What This Tells Us

The enhanced logging will help identify:

1. **Format Issues**: Whether LangGraph is using SSE format (`data: ...`) or newline-delimited JSON
2. **Whitespace Problems**: Extra spaces, tabs, or other characters
3. **Incomplete Chunks**: Lines that are split across network packets
4. **Special Markers**: Keep-alive pings, comments, or control messages

## Improvements Made

### Better SSE Prefix Handling
```javascript
// OLD: Only handled "data: " with a space
if (line.startsWith('data: ')) {
  jsonLine = line.substring(6);
}

// NEW: Handles "data:" with or without space, and trims
let jsonLine = line.trim();
if (jsonLine.startsWith('data:')) {
  jsonLine = jsonLine.substring(5).trim();
}
```

### Better Empty Line Detection
```javascript
// OLD: Only checked after prefix removal
if (jsonLine.startsWith(':') || jsonLine === '[DONE]') {
  continue;
}

// NEW: Also checks for empty strings after trimming
if (jsonLine.startsWith(':') || jsonLine === '[DONE]' || !jsonLine) {
  console.log('⏭️ Skipping line (comment/done/empty)');
  continue;
}
```

## Testing Steps

1. **Open the autotagger page** in your browser
2. **Open DevTools Console** (F12)
3. **Trigger the autotagger** on any GitHub repo
4. **Watch the console output**

You should now see:
- 🔍 Every raw line received from the server
- ⏭️ Lines that are skipped (with reason)
- ✅ Successfully parsed chunks
- ❌ Any parse errors with full details

## What to Look For

### Good Signs ✅
- Lots of `✅ Parsed chunk:` messages
- Few or no `❌ Parse error:` messages
- `⏭️ Skipping` messages for empty lines and comments (expected)

### Bad Signs ❌
- Many `❌ Parse error:` messages
- Raw lines that don't look like JSON
- Unexpected characters in the raw lines

## Next Steps Based on Output

### If you see SSE format (data: prefix)
The new code should handle this correctly now.

### If you see raw JSON (no prefix)
The code handles this too - the `startsWith('data:')` check will fail and the line will be parsed as-is.

### If you see mixed formats
This would be unusual and might indicate an issue with the LangGraph server itself.

### If parse errors persist
Share the console output showing:
- The 🔍 raw lines that are failing
- The ❌ error messages
- Any patterns you notice (every Nth line, specific event types, etc.)

## Temporary Diagnostic Code

This enhanced logging is intentionally verbose for debugging. Once we confirm the streaming works correctly, we can:
- Remove or reduce the diagnostic logs
- Keep only the essential error logging
- Add configuration to enable/disable verbose mode

## Expected Behavior

With a properly working LangGraph stream, you should see:
1. Thread creation (or generation)
2. Stream start message: `🌊 Starting stream with thread: ...`
3. Many successful chunk parses: `✅ Parsed chunk: ...`
4. Progress updates in the UI
5. Stream completion: `🌊 Stream complete`
6. Final tag extraction and display

The new diagnostics will help us identify exactly where in this flow any issues occur.

