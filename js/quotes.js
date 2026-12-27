/**
 * quotes.js — Curated motivational quotes for PaceFlow (on-open splash + Today card).
 */

export const QUOTES = [
  { text: "Small daily wins compound into results nobody can ignore.", author: "Daily OS", tag: "Consistency" },
  { text: "You don't need to feel ready. You just need to start the first 5 minutes.", author: "Action First", tag: "Momentum" },
  { text: "Discipline is choosing between what you want now and what you want most.", author: "Abraham Lincoln", tag: "Discipline" },
  { text: "The only bad run is the one that didn't happen.", author: "Running Mantra", tag: "Running" },
  { text: "We are what we repeatedly do. Excellence, then, is not an act, but a habit.", author: "Will Durant", tag: "Habits" },
  { text: "Don't break the chain. Protect the streak, even on low-energy days.", author: "Streak Rule", tag: "Streaks" },
  { text: "Amateurs wait for inspiration. The rest of us just get up and get to work.", author: "Stephen King", tag: "Focus" },
  { text: "It gets easier. Every day it gets a little easier. But you gotta do it every day.", author: "BoJack Horseman", tag: "Consistency" },
  { text: "Your future self is watching right now through your memories.", author: "Perspective", tag: "Mindset" },
  { text: "Done at 80% today beats perfect never.", author: "Builder's Rule", tag: "Execution" },
  { text: "Fall in love with the boredom of showing up.", author: "James Clear", tag: "Habits" },
  { text: "Energy follows motion. Lace up first, negotiate with your brain later.", author: "Running Mantra", tag: "Running" },
  { text: "A year from now you'll wish you had started today.", author: "Karen Lamb", tag: "Momentum" },
  { text: "Win the morning, win the day.", author: "Tim Ferriss", tag: "Routine" },
  { text: "Hard choices, easy life. Easy choices, hard life.", author: "Jerzy Gregorek", tag: "Discipline" },
  { text: "Success is the sum of small efforts, repeated day in and day out.", author: "Robert Collier", tag: "Consistency" },
  { text: "You never regret a workout, a run, or a cleared to-do list.", author: "Daily OS", tag: "Action" },
  { text: "Focus on the step in front of you, not the whole staircase.", author: "Martin Luther King Jr.", tag: "Focus" },
  { text: "Mood follows action — not the other way around.", author: "Rich Roll", tag: "Running" },
  { text: "How you do anything is how you do everything.", author: "Martha Beck", tag: "Standards" },
  { text: "Make it so easy to start that you can't say no.", author: "Atomic Rule", tag: "Habits" },
  { text: "One percent better every single day is 37x better in a year.", author: "James Clear", tag: "Growth" },
  { text: "Keep the promises you make to yourself. That's where real confidence lives.", author: "Self-Trust", tag: "Discipline" },
  { text: "Progress, not perfection. Log it and move forward.", author: "Daily OS", tag: "Progress" }
];

export function getRandomQuote(excludeText = null) {
  const pool = excludeText ? QUOTES.filter((q) => q.text !== excludeText) : QUOTES;
  const idx = Math.floor(Math.random() * pool.length);
  return pool[idx] || QUOTES[0];
}

export function getQuoteOfTheDay(dateKey) {
  let hash = 0;
  for (let i = 0; i < dateKey.length; i++) {
    hash = (hash * 31 + dateKey.charCodeAt(i)) >>> 0;
  }
  return QUOTES[hash % QUOTES.length];
}
