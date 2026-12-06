import { apiRequest } from "../../../services/api/api-client.js";

function normalizeAuthenticatedUser(user) {
  if (!user) return user;

  return {
    ...user,
    businessId: user.businessId ?? user.business_id,
  };
}

export async function loginService(credentials) {
  const result = await apiRequest("/auth/login", {
    method: "POST",
    body: JSON.stringify(credentials),
  });

  return normalizeAuthenticatedUser(result.data.user);
}

export async function googleLoginService(credential) {
  const result = await apiRequest("/auth/google", {
    method: "POST",
    body: JSON.stringify({ credential }),
  });

  return normalizeAuthenticatedUser(result.data.user);
}

export async function registerService(details) {
  const result = await apiRequest("/auth/register", {
    method: "POST",
    body: JSON.stringify(details),
  });

  return result.data;
}

export async function getCurrentUserService() {
  const result = await apiRequest("/auth/me");
  return normalizeAuthenticatedUser(result.data.user);
}

export async function logoutService() {
  return apiRequest("/auth/logout", {
    method: "POST",
  });
}
