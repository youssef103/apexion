import assert from "node:assert/strict";
import test from "node:test";
import { withEmailSignature } from "./email-signature.ts";

const email = { to: ["recipient@example.invalid"], subject: "Hello", text: "Hi" };

test("keeps email unchanged without a default signature", () => {
  assert.equal(withEmailSignature(email, null), email);
});

test("appends the signature to plain-text messages", () => {
  assert.deepEqual(withEmailSignature(email, "Name\nTeam"), {
    ...email,
    text: "Hi\n\n-- \nName\nTeam",
  });
});

test("renders signature text as escaped HTML within a full email document", () => {
  const signed = withEmailSignature({ ...email, html: "<html><body>Hi</body></html>" }, "<Team> & Co\nSupport");
  assert.equal(signed.html, "<html><body>Hi<p>-- <br>&lt;Team&gt; &amp; Co<br>Support</p></body></html>");
  assert.equal(signed.text, "Hi\n\n-- \n<Team> & Co\nSupport");
});

test("places the signature before the last closing body tag", () => {
  const signed = withEmailSignature(
    { ...email, html: "<html><body><!-- </body> -->Hi</body></html>" },
    "Team",
  );
  assert.equal(signed.html, "<html><body><!-- </body> -->Hi<p>-- <br>Team</p></body></html>");
});
