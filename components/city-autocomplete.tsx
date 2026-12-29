"use client"

/**
 * 16-Bit Weather Platform - v1.0.0
 *
 * Copyright (C) 2025 16-Bit Weather
 * Licensed under Fair Source License, Version 0.9
 *
 * Use Limitation: 5 users
 * See LICENSE file for full terms
 *
 * BETA SOFTWARE NOTICE:
 * This software is in active development. Features may change.
 * Report issues: https://github.com/jelrod27/Weather-application-/issues
 */


import { useState, useEffect, useRef, useCallback } from "react"
import { useRouter } from "next/navigation"
import { cn } from "@/lib/utils"
import { searchCities, type CityData } from "@/lib/cities"
import type { ThemeType } from "@/lib/theme-config"

interface CityAutocompleteProps {
  inputId: string;
  query: string;
  onSelect: (city: CityData) => void;
  onQueryChange: (query: string) => void;
  theme?: ThemeType;
  isVisible: boolean;
  onVisibilityChange: (visible: boolean) => void;
}

export default function CityAutocomplete({
  inputId,
  query,
  onSelect,
  isVisible,
  onVisibilityChange
}: CityAutocompleteProps) {
  const [suggestions, setSuggestions] = useState<CityData[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(-1);
  const router = useRouter();
  const containerRef = useRef<HTMLDivElement>(null);

  const themeClasses = {
    dropdown: "bg-popover border-primary text-popover-foreground",
    item: "hover:bg-accent hover:text-accent-foreground",
    selectedItem: "bg-primary text-primary-foreground",
    cityName: "text-foreground",
    location: "text-primary",
    pageIndicator: "text-primary"
  };

  useEffect(() => {
    if (query.length >= 2) {
      const results = searchCities(query, 4);
      setSuggestions(results);
      setSelectedIndex(-1);
      onVisibilityChange(results.length > 0);
    } else {
      setSuggestions([]);
      setSelectedIndex(-1);
      onVisibilityChange(false);
    }
  }, [query, onVisibilityChange]);

  const handleCitySelect = useCallback((city: CityData) => {
    if (city.hasPage && city.pageSlug) {
      router.push(`/weather/${city.pageSlug}`);
    } else {
      onSelect(city);
    }
    onVisibilityChange(false);
    setSelectedIndex(-1);
  }, [router, onSelect, onVisibilityChange]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!isVisible || suggestions.length === 0) return;

      switch (e.key) {
        case 'ArrowDown':
          const activeElement = document.activeElement as HTMLInputElement;
          if (activeElement && (activeElement.type === 'text' || activeElement.tagName === 'INPUT')) {
            e.preventDefault();
            setSelectedIndex(prev =>
              prev < suggestions.length - 1 ? prev + 1 : prev
            );
          }
          break;
        case 'ArrowUp':
          const activeElementUp = document.activeElement as HTMLInputElement;
          if (activeElementUp && (activeElementUp.type === 'text' || activeElementUp.tagName === 'INPUT')) {
            e.preventDefault();
            setSelectedIndex(prev => prev > 0 ? prev - 1 : -1);
          }
          break;
        case 'Enter':
          const activeElementEnter = document.activeElement as HTMLInputElement;
          if (activeElementEnter && (activeElementEnter.type === 'text' || activeElementEnter.tagName === 'INPUT') &&
              selectedIndex >= 0 && selectedIndex < suggestions.length) {
            e.preventDefault();
            handleCitySelect(suggestions[selectedIndex]);
          }
          break;
        case 'Escape':
          e.preventDefault();
          onVisibilityChange(false);
          setSelectedIndex(-1);
          break;
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isVisible, suggestions, selectedIndex, onVisibilityChange, handleCitySelect]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      // Focus reopens suggestions before the input's click reaches the document.
      if (event.target instanceof HTMLInputElement && event.target.id === inputId) return;
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        onVisibilityChange(false);
      }
    };

    // Let the clicked control receive its click before collapsing the list moves it.
    document.addEventListener('click', handleClickOutside);
    return () => document.removeEventListener('click', handleClickOutside);
  }, [inputId, onVisibilityChange]);

  if (!isVisible || suggestions.length === 0) {
    return null;
  }

  return (
    <div
      ref={containerRef}
      className={cn(
        "@container mt-2 border rounded",
        "font-mono text-sm max-h-64 overflow-y-auto",
        themeClasses.dropdown
      )}
    >
      {suggestions.map((city, index) => (
        <div
          key={`${city.name}-${city.country}-${city.state || ''}`}
          className={cn(
            "px-[16px] py-3 cursor-pointer transition-colors duration-150",
            "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-0! border-b border-border/20",
            "last:border-b-0",
            selectedIndex === index ? themeClasses.selectedItem : themeClasses.item
          )}
          onClick={() => handleCitySelect(city)}
          onMouseEnter={() => setSelectedIndex(index)}
        >
          <div className={cn(
            "col-span-full @min-[12rem]:col-span-1 font-semibold text-sm [overflow-wrap:anywhere]",
            selectedIndex === index ? "text-primary-foreground" : themeClasses.cityName
          )}>
            {city.name}
          </div>
          <div className={cn(
            "col-start-1 row-start-2 text-xs opacity-80 [overflow-wrap:anywhere]",
            selectedIndex === index ? "text-primary-foreground" : themeClasses.location
          )}>
            {city.country === "US" && city.state ? city.state : city.country}
          </div>

          {city.hasPage && city.pageSlug && (
            <div className={cn(
              "col-start-2 row-start-2 @min-[12rem]:row-start-1 @min-[12rem]:row-span-2 text-xs font-bold",
              selectedIndex === index ? "text-primary-foreground" : themeClasses.pageIndicator
            )}>
              Forecast
            </div>
          )}
        </div>
      ))}

      <div className={cn(
        "hidden sm:pointer-fine:block px-4 py-2 text-xs border-t border-border/20",
        "text-center text-muted-foreground"
      )}>
        ↑↓ Navigate • Enter Select • Esc Close
      </div>
    </div>
  );
}
