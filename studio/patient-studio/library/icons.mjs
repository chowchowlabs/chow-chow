import {
  createElement,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  BookCopy,
  BookOpen,
  BookPlus,
  Bookmark,
  Camera,
  ChartNoAxesCombined,
  Check,
  ChefHat,
  ChevronDown,
  ChevronRight,
  Clock,
  Link,
  NotebookPen,
  Pencil,
  PencilLine,
  Plus,
  Search,
  SlidersHorizontal,
  Sparkles,
  Utensils,
  X,
} from "lucide";
const icons = {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  BookCopy,
  BookOpen,
  BookPlus,
  Bookmark,
  Camera,
  ChartNoAxesCombined,
  Check,
  ChefHat,
  ChevronDown,
  ChevronRight,
  Clock,
  Link,
  NotebookPen,
  Pencil,
  PencilLine,
  Plus,
  Search,
  SlidersHorizontal,
  Sparkles,
  Utensils,
  X,
};
export function renderIcons(root) {
  for (const placeholder of root.querySelectorAll("i[data-lucide]")) {
    const key = placeholder.dataset.lucide;
    const name = key
      .split("-")
      .map((part) => part[0].toUpperCase() + part.slice(1))
      .join("");
    if (!icons[name]) continue;
    const svg = createElement(icons[name]);
    svg.setAttribute("class", "lucide lucide-" + key);
    svg.setAttribute("aria-hidden", "true");
    placeholder.replaceWith(svg);
  }
}
