// Invented goals. Never put a real player's goals in this repository.
export const sampleGoals = [
  ["Learn to juggle three balls", 1], ["Bake a loaf of bread", 2], ["Swim 1 km without stopping", 3],
  ["Learn 100 words of a new language", 3], ["Visit a museum", 1], ["Finish a half marathon", 4],
  ["Grow a plant from seed", 2], ["Perform a song on stage", 5], ["Read 6 novels", 2],
  ["Write a short story collection", 4], ["Meditate daily for a month", 3], ["Fix something instead of replacing it", 2],
  ["Send a postcard", 1], ["Take a photo every day for a month", 2], ["Learn to touch-type", 3],
  ["Cycle 1,000 km this year", 4], ["Learn a card trick", 2], ["Volunteer five times", 3],
  ["Learn to cook a family recipe", 2], ["Pass a language exam", 4], ["Watch a meteor shower", 1],
  ["Do 50 push-ups in one go", 3], ["Build a piece of furniture", 3], ["Learn the basics of chess openings", 3],
  ["Host a board game night", 2],
].map(([text, difficulty], position) => ({ text, difficulty, position, target: null, isPrivate: false }));

export const sampleList = sampleGoals.map((g) => `${g.text} (${g.difficulty})`).join("\n");
