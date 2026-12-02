

import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  Globe,
  Smartphone,
  MonitorPlay,
  Upload,
  Award,
  ShieldCheck,
} from "lucide-react";
import usePageMeta from "@/hooks/usePageMeta";
import { useTheme } from "@/context/useTheme";
import SITE from "@/config/site";

const PILLARS = [
  {
    icon: MonitorPlay,
    title: "Watch",
    body: "Explore short-form and long-form videos across a wide range of content, follow the channels you love, and build your own watch history.",
  },
  {
    icon: Upload,
    title: "Create & Share",
    body: "Upload videos, manage a channel, and reach your audience from both the web platform and the VidBuxApp mobile application.",
  },
  {
    icon: Award,
    title: "Rewards & Engagement",
    body: "Participate in the VidBuxApp rewards experience, track your activity, and connect with the community through leaderboards.",
  },
];

/* ─── Animation Helpers ───────────────────────────────────── */

function useInView() {
  const ref = useRef(null);
  const [inView, setInView] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setInView(true);
          observer.unobserve(el);
        }
      },
      { threshold: 0.12, rootMargin: "0px 0px -30px 0px" },
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return [ref, inView];
}

function SectionReveal({ children, className = "", delay = 0 }) {
  const [ref, inView] = useInView();

  return (
    <div
      ref={ref}
      className={className}
      style={{
        opacity: inView ? 1 : 0,
        transform: inView ? "translateY(0)" : "translateY(24px)",
        transition: `opacity 0.65s cubic-bezier(0.22, 1, 0.36, 1) ${delay}s, transform 0.65s cubic-bezier(0.22, 1, 0.36, 1) ${delay}s`,
      }}
    >
      {children}
    </div>
  );
}

/* ─── Main Page ───────────────────────────────────────────── */

export default function AboutPage() {
  usePageMeta(
    "About VidBuxApp",
    "Learn about VidBuxApp — the official video platform for watching, creating, and sharing short-form and long-form videos across the web and Android.",
  );

  const { theme } = useTheme();
  const isDark = theme === "dark";

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-14 sm:px-6 sm:py-20">
      {/* ── Hero / Intro ── */}
      <SectionReveal>
        <div className="max-w-2xl">
          <span
            className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] ${
              isDark
                ? "border-zinc-700/70 bg-zinc-900/60 text-zinc-400"
                : "border-gray-200 bg-white text-gray-500 shadow-sm"
            }`}
          >
            <span className="h-1.5 w-1.5 rounded-full bg-red-500" />
            About Us
          </span>

          <h1
            className={`mt-5 text-3xl font-bold tracking-tight sm:text-4xl lg:text-[2.75rem] ${
              isDark ? "text-white" : "text-gray-900"
            }`}
          >
            About{" "}
            <span className="bg-gradient-to-r from-red-500 to-orange-400 bg-clip-text text-transparent">
              VidBuxApp
            </span>
          </h1>

          <p
            className={`mt-5 text-base leading-relaxed sm:text-lg ${
              isDark ? "text-zinc-400" : "text-gray-600"
            }`}
          >
            VidBuxApp is a digital video platform built to be a home for
            creators and viewers. Through the official website and the
            VidBuxApp Android application, we provide a connected experience
            for watching videos, uploading content, and staying engaged with
            the community.
          </p>
        </div>
      </SectionReveal>

      {/* ── What we do ── */}
      <section className="mt-16">
        <div className="grid items-start gap-10 lg:grid-cols-2 lg:gap-14">
          <SectionReveal delay={0.05}>
            <h2
              className={`text-2xl font-semibold tracking-tight ${
                isDark ? "text-white" : "text-gray-900"
              }`}
            >
              What VidBuxApp is
            </h2>
            <div
              className={`mt-5 space-y-4 text-base leading-relaxed ${
                isDark ? "text-zinc-400" : "text-gray-600"
              }`}
            >
              <p>
                VidBuxApp is a video-sharing platform where creators can upload
                short-form and long-form videos, and viewers can watch,
                discover, and engage with content. It is designed as an
                ecosystem: the same account and content experience is available
                on the web platform and in the official mobile application.
              </p>
              <p>
                The platform is intended for everyone — casual viewers looking
                for entertainment and creators who want a channel to publish
                videos, build an audience and participate in the VidBuxApp
                rewards experience.
              </p>
              <p>
                Beyond playback, VidBuxApp provides creator-focused features
                such as channel management, a creation studio, watch history,
                favourites, subscriptions, and a copyright centre to help
                protect original work.
              </p>
            </div>
          </SectionReveal>

          <SectionReveal delay={0.12}>
            <div
              className={`rounded-2xl border p-6 sm:p-8 transition-all duration-300 ${
                isDark
                  ? "border-zinc-800 bg-zinc-900/80 hover:border-zinc-700"
                  : "border-gray-200 bg-white shadow-sm hover:shadow-md"
              }`}
            >
              <h3
                className={`text-lg font-semibold ${
                  isDark ? "text-white" : "text-gray-900"
                }`}
              >
                Brand &amp; developer
              </h3>
              <p
                className={`mt-3 text-sm leading-relaxed ${
                  isDark ? "text-zinc-400" : "text-gray-600"
                }`}
              >
                VidBuxApp is the official brand used for the website, the
                mobile application and related digital products. If and when a
                legal entity name, office address and contact registration
                details are published, they will be shown here.
              </p>

              <div className="mt-6 space-y-4">
                <div className="flex items-start gap-3.5">
                  <div
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                      isDark ? "bg-red-500/10" : "bg-red-50"
                    }`}
                  >
                    <Globe size={17} className="text-red-500" />
                  </div>
                  <div>
                    <p
                      className={`text-sm font-medium ${
                        isDark ? "text-zinc-200" : "text-gray-800"
                      }`}
                    >
                      Website
                    </p>
                    <p
                      className={`text-sm ${
                        isDark ? "text-zinc-500" : "text-gray-500"
                      }`}
                    >
                      https://vidbuxapp.com
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3.5">
                  <div
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                      isDark ? "bg-red-500/10" : "bg-red-50"
                    }`}
                  >
                    <Smartphone size={17} className="text-red-500" />
                  </div>
                  <div>
                    <p
                      className={`text-sm font-medium ${
                        isDark ? "text-zinc-200" : "text-gray-800"
                      }`}
                    >
                      Android application
                    </p>
                    <p
                      className={`text-sm ${
                        isDark ? "text-zinc-500" : "text-gray-500"
                      }`}
                    >
                      Package name:{" "}
                      <span
                        className={
                          isDark ? "text-zinc-300" : "text-gray-700"
                        }
                      >
                        {SITE.androidPackageName}
                      </span>
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </SectionReveal>
        </div>
      </section>

      {/* ── Pillars ── */}
      <section className="mt-20">
        <SectionReveal>
          <h2
            className={`text-2xl font-semibold tracking-tight ${
              isDark ? "text-white" : "text-gray-900"
            }`}
          >
            What we focus on
          </h2>
          <p
            className={`mt-2 max-w-xl text-base ${
              isDark ? "text-zinc-400" : "text-gray-600"
            }`}
          >
            Three core pillars that define the VidBuxApp experience.
          </p>
        </SectionReveal>

        <div className="mt-8 grid gap-5 md:grid-cols-3">
          {PILLARS.map((pillar, i) => {
            const Icon = pillar.icon;
            return (
              <SectionReveal key={pillar.title} delay={i * 0.08}>
                <div
                  className={`group h-full rounded-2xl border p-6 transition-all duration-300 hover:-translate-y-1 ${
                    isDark
                      ? "border-zinc-800 bg-zinc-900/80 hover:border-zinc-700 hover:bg-zinc-900"
                      : "border-gray-200 bg-white hover:border-gray-300 hover:shadow-md"
                  }`}
                >
                  <div
                    className={`flex h-11 w-11 items-center justify-center rounded-xl ring-1 transition-all duration-300 group-hover:scale-105 group-hover:bg-red-500/15 group-hover:ring-red-500/30 ${
                      isDark
                        ? "bg-zinc-800 ring-zinc-700/60"
                        : "bg-gray-100 ring-gray-200"
                    }`}
                  >
                    <Icon
                      size={19}
                      className="text-red-500 transition-transform duration-300 group-hover:scale-110"
                    />
                  </div>

                  <h3
                    className={`mt-5 text-base font-semibold ${
                      isDark ? "text-white" : "text-gray-900"
                    }`}
                  >
                    {pillar.title}
                  </h3>
                  <p
                    className={`mt-2.5 text-sm leading-relaxed ${
                      isDark ? "text-zinc-400" : "text-gray-600"
                    }`}
                  >
                    {pillar.body}
                  </p>
                </div>
              </SectionReveal>
            );
          })}
        </div>
      </section>

      {/* ── Privacy / Data note ── */}
      <SectionReveal delay={0.1}>
        <section
          className={`mt-20 rounded-2xl border p-6 sm:p-8 transition-all duration-300 ${
            isDark
              ? "border-zinc-800 bg-zinc-900/80 hover:border-zinc-700"
              : "border-gray-200 bg-white shadow-sm hover:shadow-md"
          }`}
        >
          <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
            <div
              className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl ring-1 ${
                isDark
                  ? "bg-zinc-800 ring-zinc-700/60"
                  : "bg-gray-100 ring-gray-200"
              }`}
            >
              <ShieldCheck size={20} className="text-red-500" />
            </div>

            <div className="flex-1">
              <h2
                className={`text-lg font-semibold ${
                  isDark ? "text-white" : "text-gray-900"
                }`}
              >
                How we approach your data
              </h2>
              <p
                className={`mt-2.5 max-w-2xl text-sm leading-relaxed ${
                  isDark ? "text-zinc-400" : "text-gray-600"
                }`}
              >
                We take privacy and transparency seriously. Our policies
                explain what information we collect, how it is used, and how
                you can request access or deletion. You can also contact us at
                any time for account, privacy, or support requests.
              </p>

              <div className="mt-6 flex flex-wrap gap-3">
                <Link
                  to="/privacy-policy"
                  className={`group inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-medium transition-all duration-300 hover:-translate-y-0.5 ${
                    isDark
                      ? "bg-zinc-800 text-white hover:bg-zinc-700"
                      : "bg-gray-100 text-gray-900 hover:bg-gray-200"
                  }`}
                >
                  Privacy Policy
                  <ArrowRight
                    size={15}
                    className="transition-transform group-hover:translate-x-0.5"
                  />
                </Link>

                <Link
                  to="/contact"
                  className={`group inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-medium transition-all duration-300 hover:-translate-y-0.5 ${
                    isDark
                      ? "bg-zinc-800 text-white hover:bg-zinc-700"
                      : "bg-gray-100 text-gray-900 hover:bg-gray-200"
                  }`}
                >
                  Contact Us
                  <ArrowRight
                    size={15}
                    className="transition-transform group-hover:translate-x-0.5"
                  />
                </Link>
              </div>
            </div>
          </div>
        </section>
      </SectionReveal>
    </div>
  );
}