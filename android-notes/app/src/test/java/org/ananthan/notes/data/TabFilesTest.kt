package org.ananthan.notes.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.nio.file.Files

class TabFilesTest {
    private val files = TabFiles(Files.createTempDirectory("tabs").toFile())

    @Test
    fun writesReadsAndDeletes() {
        files.write("p1", "default", "<p>hi</p>")
        assertEquals("<p>hi</p>", files.read("p1", "default"))
        files.deletePage("p1")
        assertNull(files.read("p1", "default"))
    }

    @Test
    fun oddKeysStayInsideTheFolder() {
        files.write("p1", "../../evil", "x")
        assertEquals("x", files.read("p1", "../../evil"))
        assertEquals(1, files.root.walk().filter { it.isFile }.count())
        assertEquals(true, files.root.walk().filter { it.isFile }.all { it.canonicalPath.startsWith(files.root.canonicalPath) })
    }

    @Test
    fun movesAPageToANewId() {
        files.write("local-1", "default", "<p>x</p>")
        files.movePage("local-1", "srv1")
        assertNull(files.read("local-1", "default"))
        assertEquals("<p>x</p>", files.read("srv1", "default"))
    }
}
