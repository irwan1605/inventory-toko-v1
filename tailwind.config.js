module.exports = {
    content: [
      './src/**/*.{js,jsx,ts,tsx}',
    ],
    // Preserve the production stylesheet after removing legacy source files.
    safelist: [
      "animate-spin", "bg-black/30", "bg-blue-800", "bg-green-700",
      "bg-indigo-50", "bg-yellow-50", "border-b-2", "border-blue-200",
      "border-blue-600", "border-yellow-200", "contents", "disabled:bg-gray-100",
      "disabled:cursor-not-allowed", "divide-gray-200", "divide-y", "focus:ring-blue-500",
      "from-blue-500", "hover:bg-blue-600", "hover:bg-gray-200", "hover:bg-green-50",
      "hover:bg-orange-50", "hover:bg-purple-50", "hover:bg-red-100", "hover:bg-red-50",
      "items-stretch", "left-3", "lg:grid-cols-1", "lg:grid-cols-4",
      "max-h-[420px]", "max-w-3xl", "md:space-x-2", "md:space-y-0",
      "my-4", "outline", "pl-9", "pr-3",
      "py-8", "rounded-md", "space-x-8", "table-auto",
      "text-blue-800", "text-gray-900", "text-green-800", "text-purple-600",
      "text-red-800", "text-sky-600", "text-yellow-800", "to-blue-700",
      "to-emerald-700", "to-orange-700", "top-3", "w-28",
      "whitespace-pre",
    ],
    theme: {
      extend: {},
    },
    plugins: [],
  }
  