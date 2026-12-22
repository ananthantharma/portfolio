package org.ananthan.notes.api

import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import okhttp3.OkHttpClient
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

class TasksApiTest {
    private val server = MockWebServer()
    private lateinit var api: NotesApi

    private fun ok(name: String) = server.enqueue(MockResponse.Builder().code(200)
        .body(javaClass.classLoader!!.getResource("api/$name.json")!!.readText()).build())
    private fun okTask() = server.enqueue(MockResponse.Builder().code(200)
        .body("""{"success":true,"data":{"_id":"T9","title":"x","priority":"None","isCompleted":false,"subtasks":[]}}""").build())
    private fun sent(): JsonObject = Json.parseToJsonElement(server.takeRequest().body!!.utf8()).jsonObject

    @Before fun setUp() { server.start(); api = NotesApi(server.url("/"), OkHttpClient()) { "c=1" } }
    @After fun tearDown() = server.close()

    @Test
    fun tasksReadThePageLinkChecklistAndDueDay() = runTest {
        ok("todos")
        val list = api.tasks()
        assertEquals("/api/todos", server.takeRequest().url.encodedPath)
        val t = list[0]
        assertEquals("P1", t.linkedPageId)
        assertEquals("Weekly sync", t.linkedPageTitle)
        assertEquals("Actions", t.tabName)
        assertEquals("2026-12-23", t.dueDay)
        assertEquals(listOf("Draft" to true, "Review with Sarah" to false), t.subtasks.map { it.title to it.isCompleted })
        assertTrue(list[1].done)
        assertNull(list[1].dueDay)
        assertNull(list[1].linkedPageId)
        assertEquals("None", list[2].priority) // unknown priority is treated as none
        assertEquals(listOf("a.pdf"), t.attachments.map { it.name }) // a file without an id still reads
    }

    @Test
    fun tasksReadTheirHeading() = runTest {
        ok("todos")
        val list = api.tasks()
        assertEquals("V1", list[0].vendorId)
        assertEquals("Acme Corp", list[0].vendorName)
        assertNull(list[0].taskGroupId)
        assertEquals("G1", list[1].taskGroupId)
        assertEquals(3.0, list[1].order!!, 0.0)
        assertNull(list[1].vendorId)
    }

    @Test
    fun myGroupsAreListed() = runTest {
        ok("task-groups")
        val groups = api.taskGroups()
        assertEquals("/api/task-groups", server.takeRequest().url.encodedPath)
        assertEquals(listOf("G1" to "Home", "G2" to "Side project"), groups.map { it._id to it.name })
    }

    @Test
    fun createSendsLinkChecklistAndPlainDate() = runTest {
        okTask()
        api.createTask(NewTaskBody("Plan trip", "Medium", "2026-12-24", "Book early", listOf(SubtaskDto(title = "Train"), SubtaskDto(title = "Hotel")), "P1", "T-tab-1", "Actions"))
        val req = server.takeRequest()
        assertEquals("POST", req.method)
        assertEquals("/api/todos", req.url.encodedPath)
        val body = Json.parseToJsonElement(req.body!!.utf8()).jsonObject
        assertEquals("Plan trip", body["title"]!!.jsonPrimitive.content)
        assertEquals("2026-12-24", body["dueDate"]!!.jsonPrimitive.content)
        assertEquals("P1", body["sourcePageId"]!!.jsonPrimitive.content)
        assertEquals("Actions", body["tabName"]!!.jsonPrimitive.content)
        val subs = body["subtasks"]!!.jsonArray
        assertEquals(2, subs.size)
        assertFalse(subs[0].jsonObject.containsKey("_id"))
        assertEquals("false", subs[0].jsonObject["isCompleted"]!!.jsonPrimitive.content)
    }

    @Test
    fun createWithoutLinkLeavesLinkOut() = runTest {
        okTask()
        api.createTask(NewTaskBody("Buy milk"))
        val body = sent()
        assertFalse(body.containsKey("sourcePageId"))
        assertFalse(body.containsKey("dueDate"))
    }

    @Test
    fun updateSendsOnlyTheGivenFields() = runTest {
        okTask()
        api.updateTask("T1", TaskChanges(isCompleted = true))
        val req = server.takeRequest()
        assertEquals("PUT", req.method)
        assertEquals("/api/todos/T1", req.url.encodedPath)
        assertEquals(setOf("isCompleted"), Json.parseToJsonElement(req.body!!.utf8()).jsonObject.keys)
    }

    @Test
    fun clearingTheDueDateSendsEmpty() = runTest {
        okTask()
        api.updateTask("T1", TaskChanges(dueDate = ""))
        assertEquals("", sent()["dueDate"]!!.jsonPrimitive.content)
    }

    @Test
    fun voiceTasksSendsTranscriptDayAndZone() = runTest {
        ok("voice-tasks")
        val drafts = api.voiceTasks("call the plumber tomorrow and buy milk eggs bread", "2026-12-22", "Asia/Colombo")
        val req = server.takeRequest()
        assertEquals("/api/gemini/voice-tasks", req.url.encodedPath)
        val body = Json.parseToJsonElement(req.body!!.utf8()).jsonObject
        assertEquals("2026-12-22", body["today"]!!.jsonPrimitive.content)
        assertEquals("Asia/Colombo", body["timeZone"]!!.jsonPrimitive.content)
        assertEquals(listOf("Call the plumber", "Groceries"), drafts.map { it.title })
        assertEquals(listOf("Milk", "Eggs", "Bread"), drafts[1].subtasks)
        assertEquals("2026-12-23", drafts[0].dueDate)
    }
}
