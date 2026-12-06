const API_URL = (import.meta.env.VITE_API_URL || "http://localhost:3000")
  .replace(/\/+$/, "");

export async function apiRequest(path, options = {}) {
  const headers = new Headers(options.headers || {});
  const requestBody = options.body;
  const isFormData =
    typeof FormData !== "undefined" && requestBody instanceof FormData;

  if (requestBody != null && !isFormData && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  let response;
  const isPlainObject =
    requestBody !== null &&
    typeof requestBody === "object" &&
    (Object.getPrototypeOf(requestBody) === Object.prototype ||
      Object.getPrototypeOf(requestBody) === null);

  try {
    response = await fetch(`${API_URL}${path}`, {
      ...options,
      body: isPlainObject ? JSON.stringify(requestBody) : requestBody,
      headers,
      credentials: "include",
    });
  } catch {
    const error = new Error(
      "Unable to connect to Beevo. Please check your internet connection and try again.",
    );
    error.code = "NETWORK_ERROR";
    throw error;
  }

  const result = await response.json().catch(() => ({}));

  if (!response.ok || result.success === false) {
    const error = new Error(
      result.message || "Something went wrong. Please try again.",
    );

    error.status = response.status;
    error.errors = result.errors;

    throw error;
  }

  return result;
}
