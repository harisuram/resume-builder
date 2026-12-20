import { handleOptimizePost } from "@/lib/optimizeServer";

export async function POST(request: Request) {
  return handleOptimizePost(request, {
    AI_PROVIDERS: process.env.AI_PROVIDERS,
    GROQ_API_KEY: process.env.GROQ_API_KEY,
    GROQ_MODEL: process.env.GROQ_MODEL,
    MISTRAL_API_KEY: process.env.MISTRAL_API_KEY,
    MISTRAL_MODEL: process.env.MISTRAL_MODEL,
  });
}