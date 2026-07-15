package org.aione.termgrid.terminal

class OutputLineBuffer(maxLines: Int) {
    companion object {
        const val DEFAULT_MAX_LINES = 5000
        const val MIN_MAX_LINES = 100
        const val MAX_MAX_LINES = 100000
        const val MAX_LINE_LENGTH = 65536
    }

    private var maxLines = normalizeMaxLines(maxLines)
    private var lines = arrayOfNulls<String>(this.maxLines)
    private var start = 0
    private var size = 0
    private var currentLine = ""

    @Synchronized
    fun append(data: String) {
        if (data.isEmpty()) return

        val parts = data.split('\n')
        parts.forEachIndexed { index, part ->
            appendToCurrentLine(part)

            if (index < parts.lastIndex) {
                val completedLine = currentLine + "\n"
                currentLine = ""
                pushCompletedLine(completedLine)
            }
        }

        trimCompletedLines(if (currentLine.isNotEmpty()) maxLines - 1 else maxLines)
    }

    @Synchronized
    fun clear() {
        lines = arrayOfNulls(maxLines)
        start = 0
        size = 0
        currentLine = ""
    }

    @Synchronized
    fun setMaxLines(value: Int) {
        val normalizedMaxLines = normalizeMaxLines(value)
        if (normalizedMaxLines == maxLines) return

        val completedLimit = normalizedMaxLines - if (currentLine.isNotEmpty()) 1 else 0
        val retainedLines = getCompletedLines().takeLast(completedLimit.coerceAtLeast(0))

        maxLines = normalizedMaxLines
        lines = arrayOfNulls(maxLines)
        start = 0
        size = 0
        retainedLines.forEach(::pushCompletedLine)
    }

    @Synchronized
    fun content(): String {
        return buildString {
            getCompletedLines().forEach(::append)
            append(currentLine)
        }
    }

    private fun appendToCurrentLine(data: String) {
        if (data.isEmpty()) return

        if (data.length >= MAX_LINE_LENGTH) {
            currentLine = data.takeLast(MAX_LINE_LENGTH)
            return
        }

        val availableLength = MAX_LINE_LENGTH - data.length
        currentLine = currentLine.takeLast(availableLength) + data
    }

    private fun pushCompletedLine(line: String) {
        if (size < maxLines) {
            val targetIndex = (start + size) % maxLines
            lines[targetIndex] = line
            size += 1
            return
        }

        lines[start] = line
        start = (start + 1) % maxLines
    }

    private fun trimCompletedLines(limit: Int) {
        while (size > limit) {
            lines[start] = null
            start = (start + 1) % maxLines
            size -= 1
        }
    }

    private fun getCompletedLines(): List<String> {
        return List(size) { index ->
            lines[(start + index) % maxLines].orEmpty()
        }
    }

    private fun normalizeMaxLines(value: Int): Int {
        return value.coerceAtLeast(1)
    }
}
