import { useCallback, useMemo } from 'react';
import { useSavedDeals } from '@/hooks/useSavedDeals';

export interface UseFavoritesReturn {
  favorites: string[];
  toggleFavorite: (slug: string) => void;
  isFavorite: (slug: string) => boolean;
  count: number;
}

export function useFavorites(): UseFavoritesReturn {
  const { savedList, savedSet, toggle } = useSavedDeals();

  const favorites = useMemo(() => [...savedList], [savedList]);

  const toggleFavorite = useCallback(
    (slug: string) => {
      toggle(slug);
    },
    [toggle]
  );

  const isFavorite = useCallback(
    (slug: string) => {
      if (typeof slug !== 'string') return false;
      const clean = slug.trim();
      return clean ? savedSet.has(clean) : false;
    },
    [savedSet]
  );

  return {
    favorites,
    toggleFavorite,
    isFavorite,
    count: favorites.length,
  };
}
