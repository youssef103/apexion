import assert from "node:assert/strict";
import test from "node:test";
import { decodeXml, escapeXml, has, inner, multistatus } from "./xml-lite.ts";

const SAMPLE = `<?xml version="1.0"?>
<d:multistatus xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav">
 <d:response>
  <d:href>/1/calendars/home/</d:href>
  <d:propstat><d:prop><d:displayname>Home &amp; Family</d:displayname>
   <d:resourcetype><d:collection/><c:calendar/></d:resourcetype>
   <c:supported-calendar-component-set><c:comp name="VEVENT"/></c:supported-calendar-component-set>
  </d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat>
 </d:response>
 <d:response>
  <d:href>/1/calendars/inbox/</d:href>
  <d:propstat><d:prop><d:displayname/></d:prop><d:status>HTTP/1.1 404 Not Found</d:status></d:propstat>
 </d:response>
</d:multistatus>`;

test("multistatus splits responses and reads props by local name", () => {
  const [home, inbox] = multistatus(SAMPLE);
  assert.equal(home!.href, "/1/calendars/home/");
  assert.equal(decodeXml(inner(home!.xml, "displayname")!), "Home & Family");
  assert.ok(has(home!.xml, "calendar"));
  assert.ok(has(home!.xml, "comp"));
  assert.equal(inbox!.ok, false);
  assert.equal(inner(inbox!.xml, "displayname"), "");
});

test("escape and decode round-trip", () => {
  assert.equal(decodeXml(escapeXml(`a<b>&"c"`)), `a<b>&"c"`);
  assert.equal(decodeXml("<![CDATA[x < y]]>"), "x < y");
});
