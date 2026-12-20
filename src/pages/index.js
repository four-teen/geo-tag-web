import Head from "next/head";
import Image from "next/image";
import { Button, Form, Input } from "antd";
import { useRouter } from "next/router";
import { useEffect, useState } from "react";
import { toast } from "react-toastify";
import Cookies from "js-cookie";
import { login } from "./api/login";
import { getPostSignInLocation } from "../utils/householdRoutes";
import LocationLoader from "../components/LocationLoader";
import { APP_NAME } from "../utils/appName";

const COMPACT_LOGIN_MEDIA = "(max-width: 1366px)";
const LOGIN_INTRO_MEDIA = `${COMPACT_LOGIN_MEDIA} and (prefers-reduced-motion: no-preference)`;
const introLogoPieces = ["left", "sun", "right", "base", "stars"];

function startLoginIntro(mediaQuery) {
  const root = document.documentElement;
  if (root.dataset.loginIntro || !window.matchMedia(mediaQuery).matches) return;

  root.dataset.loginIntro = "loading";
  const finish = (event) => {
    if (event && event.target.id !== "login-intro") return;
    root.dataset.loginIntro = "finished";
    root.style.removeProperty("--login-intro-image");
    observer.disconnect();
    document.removeEventListener("animationend", finish);
    window.clearTimeout(imageTimeout);
  };

  const waitForLogo = () => {
    const image = document.getElementById("login-logo-image");
    if (!image) return;
    observer.disconnect();
    image.decode().then(() => {
      if (root.dataset.loginIntro !== "loading") return;
      window.clearTimeout(imageTimeout);
      root.style.setProperty("--login-intro-image", `url(${JSON.stringify(image.currentSrc || image.src)})`);
      root.dataset.loginIntro = "playing";
    }, () => finish());
  };

  const observer = new MutationObserver(waitForLogo);
  const imageTimeout = window.setTimeout(finish, 4000);
  document.addEventListener("animationend", finish);
  observer.observe(root, { childList: true, subtree: true });
  waitForLogo();
}

// Activate before the first paint on a direct visit. The effect covers client-side navigation.
const loginIntroScript = `(${startLoginIntro})(${JSON.stringify(LOGIN_INTRO_MEDIA)});`;

export default function Home() {
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    startLoginIntro(LOGIN_INTRO_MEDIA);
  }, []);

  const onFinish = async (values) => {
    if (submitting) return;

    setSubmitting(true);

    try {
      const res = await login(values);

      const rawToken = res.data?.data?.token || "";
      const normalizedToken = rawToken.includes("|") ? rawToken.split("|")[1] : rawToken;

      Cookies.set("accessToken", normalizedToken);
      Cookies.set("id", res.data?.data?.id);
      Cookies.set("username", res.data?.data?.username || res.data?.data?.name);
      const avatarUrl =
        res.data?.data?.avatar_url ||
        res.data?.data?.profile_image ||
        res.data?.data?.profile_photo_url ||
        "";
      if (avatarUrl) {
        Cookies.set("avatar_url", avatarUrl);
      } else {
        Cookies.remove("avatar_url");
      }
      Cookies.set("designation", res.data?.data?.designation || "");
      Cookies.set("role", res.data?.data?.role || "staff");
      Cookies.set("is_active", String(res.data?.data?.is_active ? 1 : 0));
      Cookies.set("can_delete", String(res.data?.data?.can_delete ? 1 : 0));
      const mustChangePassword = Boolean(res.data?.data?.must_change_password);
      Cookies.set("must_change_password", String(mustChangePassword ? 1 : 0));
      Cookies.set("barangay_scope", res.data?.data?.barangay_scope || "ALL");
      Cookies.set("barangay_ids", JSON.stringify(res.data?.data?.barangay_ids || []));
      Cookies.set("tokenApiUrl", process.env.NEXT_PUBLIC_API_URL || "");

      toast.success("Login successful", { position: "top-center" });
      await router.replace(getPostSignInLocation(router.query.household, mustChangePassword));
    } catch (error) {
      toast.error("Login failed", { position: "top-center" });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <Head>
        <title>{APP_NAME + " | Login"}</title>
        <script key="login-intro-setup" dangerouslySetInnerHTML={{ __html: loginIntroScript }} />
      </Head>

      <div className="login-page">
        <div id="login-intro" className="login-intro" aria-hidden="true">
          <div className="login-intro-brand">
            <div className="login-intro-mark">
              {introLogoPieces.map((piece) => (
                <span key={piece} className={`login-intro-piece login-intro-piece--${piece}`} />
              ))}
              <svg className="login-intro-ring" viewBox="0 0 100 100" fill="none" focusable="false">
                <defs>
                  {/* Key out the logo's white backing on each piece before it moves over another. */}
                  <filter id="login-logo-ink" colorInterpolationFilters="sRGB">
                    <feColorMatrix type="matrix" values="
                      1  0  0  0     0
                      0  1  0  0     0
                      0  0  1  0     0
                     -1 -1 -1  2.85  0" />
                  </filter>
                  <linearGradient id="login-ring-color" x1="100%" y1="0%" x2="0%" y2="100%">
                    <stop offset="0.15" stopColor="#752774" />
                    <stop offset="0.5" stopColor="#efa912" />
                    <stop offset="0.85" stopColor="#126040" />
                  </linearGradient>
                </defs>
                <circle cx="50" cy="50" r="49" transform="rotate(-90 50 50)" pathLength="100"
                  stroke="url(#login-ring-color)" strokeWidth="0.95" strokeLinecap="round" strokeDasharray="100" />
              </svg>
            </div>
            <span className="login-intro-name">{APP_NAME}</span>
          </div>
        </div>
        <main className="login-panel">
          <section className="login-card" aria-labelledby="login-heading">
            <div className="login-brand">
              <div className="login-logo">
                <Image
                  id="login-logo-image"
                  src="/logo.jpg"
                  width={110}
                  height={110}
                  priority
                  sizes={`${LOGIN_INTRO_MEDIA} 342px, 110px`}
                  alt="Bagong Isulan logo"
                />
              </div>
            </div>

            <h1 id="login-heading" className="login-title">{APP_NAME} Login</h1>
            <p className="login-subtitle">Administrator, staff, municipal staff, and viewer access</p>

            <Form className="login-form" layout="vertical" onFinish={onFinish} autoComplete="on">
              <Form.Item
                label="Username"
                name="username"
                rules={[{ required: true, message: "Please input your username." }]}
              >
                <Input
                  size="large"
                  autoComplete="username"
                  disabled={submitting}
                  spellCheck={false}
                />
              </Form.Item>

              <Form.Item
                label="Password"
                name="password"
                rules={[{ required: true, message: "Please input your password." }]}
              >
                <Input.Password
                  size="large"
                  autoComplete="current-password"
                  disabled={submitting}
                />
              </Form.Item>

              <Button
                type="primary"
                size="large"
                className="login-submit"
                htmlType="submit"
                disabled={submitting}
              >
                Login
              </Button>
              {submitting && <LocationLoader inline label="Signing in" />}
            </Form>

            <p className="login-version">Version 0.8</p>
          </section>
        </main>

        <aside className="login-visual" aria-hidden="true">
          <Image
            src="/bg_1.jpg"
            alt=""
            fill
            priority
            quality={78}
            sizes={`${COMPACT_LOGIN_MEDIA} 0px, 52vw`}
            className="login-visual-image"
          />
          <div className="login-visual-overlay" />
        </aside>
      </div>

    </>
  );
}
