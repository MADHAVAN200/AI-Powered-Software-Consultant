import {
  getCookie,
  setCookie,
  deleteCookie,
  setResponseHeader,
} from "@tanstack/react-start/server";

const cookieName = () =>
  process.env.NODE_ENV === "production" ? "__Host-consultant-session" : "consultant-session";
export function sessionToken() {
  setResponseHeader("Cache-Control", "no-store");
  const token = getCookie(cookieName());
  return token && /^[a-f0-9]{64}$/.test(token) ? token : undefined;
}
export function saveSessionCookie(token: string, expires: string) {
  setResponseHeader("Cache-Control", "no-store");
  setCookie(cookieName(), token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    expires: new Date(expires),
  });
}
export function removeSessionCookie() {
  setResponseHeader("Cache-Control", "no-store");
  deleteCookie(cookieName(), {
    path: "/",
    secure: process.env.NODE_ENV === "production",
    httpOnly: true,
    sameSite: "strict",
  });
}
