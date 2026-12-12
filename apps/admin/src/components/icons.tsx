import {
  Activity,
  ArrowUpRight,
  Building2,
  CalendarCheck,
  Check,
  ChevronRight,
  Download,
  LayoutGrid,
  type LucideProps,
  Plus,
  UserRound,
  Users,
} from "lucide-react";

const icons = {
  account: UserRound,
  activity: Activity,
  arrow: ArrowUpRight,
  building: Building2,
  calendar: CalendarCheck,
  check: Check,
  chevron: ChevronRight,
  download: Download,
  grid: LayoutGrid,
  plus: Plus,
  users: Users,
};

export function Icon({
  name,
  ...props
}: LucideProps & { name: keyof typeof icons }) {
  const Glyph = icons[name];
  return <Glyph aria-hidden="true" strokeWidth={1.7} {...props} />;
}
