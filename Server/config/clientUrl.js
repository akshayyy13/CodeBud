const localClientUrl = "http://localhost:3000";

function getClientUrl() {
  const configured = process.env.CLIENT_URL ||
    (process.env.NODE_ENV !== "production" ? localClientUrl : "");
  if (!URL.canParse(configured)) {
    throw new Error("CLIENT_URL must be an HTTP or HTTPS origin");
  }
  const url = new URL(configured);
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username || url.password || url.pathname !== "/" || url.search || url.hash
  ) {
    throw new Error("CLIENT_URL must be an HTTP or HTTPS origin");
  }
  return url.origin;
}

module.exports = { getClientUrl };
