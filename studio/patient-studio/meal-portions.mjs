// Also used by the server to select the matching saved meal for a follow-up.
export const describesLeftovers = text => /\bleft[ -]?overs?\b|\b(?:what(?:['’]s| is)|what I|how much (?:is|I)) left\b|\b(?:left (?:on|in) (?:the|my) (?:plate|bowl)|after (?:I |we )?(?:ate|finished eating)|after[- ](?:eating|meal) photo|remaining (?:food|portion))\b/i.test(text);
