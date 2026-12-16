import { HowHub, howHubMetadata } from "@/components/how-guide";
import { getMessages } from "@/i18n";
import { DEFAULT_LOCALE } from "@/i18n/config";

export const metadata = howHubMetadata(DEFAULT_LOCALE);

export default function HowPage() {
  return (
    <HowHub locale={DEFAULT_LOCALE} messages={getMessages(DEFAULT_LOCALE)} />
  );
}
