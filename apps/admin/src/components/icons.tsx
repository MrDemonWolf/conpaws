import {
  Activity,
  ArrowUpRight,
  Calendar,
  Check,
  ChevronRight,
  LayoutDashboard,
  type LucideProps,
  Plus,
  Users,
} from "lucide-react";

const icons = {
  activity: Activity,
  arrow: ArrowUpRight,
  calendar: Calendar,
  check: Check,
  chevron: ChevronRight,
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
