import iconDark from "@/assets/brand/flowtracker-icon.svg.asset.json";
import iconLight from "@/assets/brand/flowtracker-icon-light.svg.asset.json";
import logoDark from "@/assets/brand/flowtracker-logo-dark.svg.asset.json";
import logoLight from "@/assets/brand/flowtracker-logo-light.svg.asset.json";
import wordmarkDark from "@/assets/brand/flowtracker-wordmark-dark.svg.asset.json";
import wordmarkLight from "@/assets/brand/flowtracker-wordmark-light.svg.asset.json";
import { cn } from "@/lib/utils";

type AppLogoVariant = "icon" | "wordmark" | "logo";

const assets = {
  icon: { light: iconLight.url, dark: iconDark.url },
  wordmark: { light: wordmarkLight.url, dark: wordmarkDark.url },
  logo: { light: logoLight.url, dark: logoDark.url },
} satisfies Record<AppLogoVariant, { light: string; dark: string }>;

export function AppLogo({
  variant = "logo",
  className,
}: {
  variant?: AppLogoVariant;
  className?: string;
}) {
  const pair = assets[variant];
  return (
    <span className={cn("inline-flex shrink-0 items-center", className)} aria-label="Flowtracker">
      <img src={pair.light} alt="Flowtracker" className="h-full w-full object-contain dark:hidden" />
      <img src={pair.dark} alt="Flowtracker" className="hidden h-full w-full object-contain dark:block" />
    </span>
  );
}