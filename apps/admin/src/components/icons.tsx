import {
  Activity,
  ArrowUpRight,
  Building2,
  Calendar,
  Check,
  ChevronRight,
  Download,
  LayoutDashboard,
  type LucideProps,
  Plus,
  Users,
} from "lucide-react";

const icons = {
  activity: Activity,
  arrow: ArrowUpRight,
  building: Building2,
  calendar: Calendar,
  check: Check,
  chevron: ChevronRight,
  download: Download,
  grid: LayoutDashboard,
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
