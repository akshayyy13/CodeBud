async function mailSender(email, title, body) {
  const apiKey = process.env.BREVO_API_KEY;
  if (!apiKey) {
    throw new Error("BREVO_API_KEY is missing");
  }

  const response = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: {
      "api-key": apiKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      sender: {
        email: process.env.BREVO_SENDER_EMAIL || "aks333552@gmail.com",
        name: "CodeBud",
      },
      to: [{ email }],
      subject: title,
      htmlContent: body,
    }),
    signal: AbortSignal.timeout(10000),
  });

  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(`Brevo rejected the email (HTTP ${response.status})`);
  }
  await response.body?.cancel();
}

module.exports = mailSender;
