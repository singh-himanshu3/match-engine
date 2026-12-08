import {APICallError,RetryError,NoObjectGeneratedError} from "ai";
export class RetrievalFailure extends Error {}
export class EmbeddingFailure extends Error {}
export function classified(error:unknown):{status:number;error:string}|undefined {
  if(RetryError.isInstance(error))return classified(error.lastError);
  if(APICallError.isInstance(error)){
    if(error.statusCode===429)return {status:429,error:"Model quota or rate limit reached. Retry later or use keyword search."};
    return {status:503,error:"Gemini request failed. Check provider configuration and availability."};
  }
  if(NoObjectGeneratedError.isInstance(error))return {status:502,error:"The model returned an invalid plan. Try a shorter request."};
  if(error instanceof Error && error.cause){const cause=classified(error.cause);if(cause)return cause;}
  if(error instanceof Error && ["TimeoutError","AbortError"].includes(error.name))return {status:504,error:"A dependency timed out. Retry or use keyword search."};
  if(error instanceof RetrievalFailure)return {status:503,error:"Job database unavailable. Check the index monitor and retry."};
  if(error instanceof EmbeddingFailure)return {status:503,error:"Query embedding unavailable"};
}