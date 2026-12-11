export const DietaryBadge = ({ type = 'veg', showLabel = false }) => {
  const isVeg = type === 'veg';
  return (
    <span className="inline-flex items-center gap-1.5" title={isVeg ? 'Vegetarian' : 'Non-Vegetarian'}>
      <span
        className={`inline-flex h-4 w-4 items-center justify-center rounded-[4px] border ${
          isVeg ? 'border-emerald-700' : 'border-red-700'
        } bg-white`}
        aria-label={isVeg ? 'Vegetarian' : 'Non-Vegetarian'}
      >
        <span
          className={`h-2 w-2 rounded-full ${isVeg ? 'bg-emerald-700' : 'bg-red-700'}`}
        />
      </span>
      {showLabel && (
        <span className={`text-xs font-medium ${isVeg ? 'text-emerald-800' : 'text-red-800'}`}>
          {isVeg ? 'Veg' : 'Non-Veg'}
        </span>
      )}
    </span>
  );
};
