
import { GoogleGenAI, Type } from "@google/genai";

// Initialize the Gemini AI client using the provided API key from environment variables
const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

export interface GameCommentaryResponse {
  text: string;
  sentiment: 'positive' | 'negative' | 'neutral';
}

export async function getGameCommentary(score: number, isGameOver: boolean = false): Promise<GameCommentaryResponse> {
  try {
    const prompt = isGameOver
      ? `The player just lost a game of Snake with a final score of ${score}. Provide a short, witty, and slightly sarcastic remark about their performance. Maybe a pun about "shedding" their life. Max 15 words.`
      : `The player is currently playing Snake and has a score of ${score}. 
         Provide ONE of the following:
         1. A very short snake pun or joke.
         2. A cool, brief fact about real-world snakes.
         3. A direct comment about their score of ${score}.
         4. A high-energy commentary about their survival.
         
         Keep it under 15 words. Categorize sentiment as positive, negative, or neutral.`;

    const response = await ai.models.generateContent({
      model: 'gemini-3-flash-preview',
      contents: prompt,
      config: {
        temperature: 1.0, // High temperature for more creative jokes/facts
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            text: {
              type: Type.STRING,
              description: "The commentary, joke, or fact.",
            },
            sentiment: {
              type: Type.STRING,
              enum: ['positive', 'negative', 'neutral'],
              description: "The sentiment of the commentary.",
            },
          },
          required: ["text", "sentiment"],
        },
      }
    });

    const result = JSON.parse(response.text || '{}');
    return {
      text: result.text || (isGameOver ? "Sss-o long, player." : "Keep slithering!"),
      sentiment: result.sentiment || (isGameOver ? 'negative' : 'neutral')
    };
  } catch (error) {
    console.error("Gemini Commentary Error:", error);
    return {
      text: isGameOver ? "You've been rattled!" : "Sss-pectacular moves!",
      sentiment: isGameOver ? 'negative' : 'positive'
    };
  }
}
