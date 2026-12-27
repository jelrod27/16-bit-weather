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

import { toast } from "@/components/ui/use-toast"

export const toastService = {
  success: (message: string, _description?: string) => {
    toast({
      title: "✅ SUCCESS",
      description: message,
      duration: 4000,
      className: "font-mono uppercase tracking-wider border-0"
    })
  },

  error: (message: string, _description?: string) => {
    toast({
      title: "❌ ERROR",
      description: message,
      variant: "destructive",
      duration: 4000,
      className: "font-mono uppercase tracking-wider border-0"
    })
  },

  warning: (message: string, _description?: string) => {
    toast({
      title: "⚠️ WARNING",
      description: message,
      duration: 4000,
      className: "font-mono uppercase tracking-wider border-0 border-yellow-500"
    })
  },

  info: (message: string, _description?: string) => {
    toast({
      title: "ℹ️ INFO",
      description: message,
      duration: 4000,
      className: "font-mono uppercase tracking-wider border-0 border-terminal-accent-info"
    })
  },
}