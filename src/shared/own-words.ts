// What a person wrote themselves in a message to the assistant. "Ask about this" puts a note's words in the message box
// for them, in "> " lines under the note's title in “ ”, and those are still the note's: they don't count when something
// is only done because the person said so (a fact remembered at once, a web address opened).

export const ownWords = (message: string): string => message.replace(/^[ \t]*>.*$|“[^”]*(?:”|$)/gm, ' ');
