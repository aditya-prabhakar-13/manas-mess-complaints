import Link from "next/link";

interface MealFilterBarProps {
  currentMeal: string;
  basePath?: string;
  extraParams?: Record<string, string>;
}

const MEALS = [
  { value: "all", label: "All meals" },
  { value: "breakfast", label: "Breakfast" },
  { value: "lunch", label: "Lunch" },
  { value: "dinner", label: "Dinner" },
  { value: "gala_dinner", label: "Gala dinner" },
];

export function MealFilterBar({
  currentMeal,
  basePath = "/smc/complaints",
  extraParams = {},
}: MealFilterBarProps) {
  const activeMeal = currentMeal.toLowerCase() || "all";

  function buildUrl(mealValue: string) {
    const params = new URLSearchParams();
    // Preserve extra parameters (e.g. month for archive)
    for (const [key, val] of Object.entries(extraParams)) {
      if (val) params.set(key, val);
    }
    if (mealValue !== "all") {
      params.set("meal", mealValue);
    }
    params.set("page", "1");
    const qs = params.toString();
    return qs ? `${basePath}?${qs}` : basePath;
  }

  return (
    <div className="row">
      {MEALS.map((m) => {
        const isActive = activeMeal === m.value;
        return (
          <Link
            key={m.value}
            href={buildUrl(m.value)}
            className={isActive ? "btn btn-sm btn-ink" : "btn btn-sm"}
            aria-current={isActive ? "true" : undefined}
          >
            {m.label}
          </Link>
        );
      })}
    </div>
  );
}
