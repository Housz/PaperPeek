import { describe, it, expect } from 'vitest';
import { translationPrompt, translationNeighbors, localPrompt, CONTEXT_TRANSLATION } from '../src/lib/translation';
import { MATH_FORMAT_GUIDANCE } from '../src/lib/prompts';
import type { Paper } from '../src/types';
import type { ReadingSelection } from '../src/lib/reading-loop';
const paper: Paper = { id:'p',title:'Paper',sourceUrl:'file:///private/secret.pdf',totalPages:2,truncated:false,pages:[{page:1,text:'Nearby context. A 5 kg load may increase under assumptions. Following context.'},{page:2,text:'UNRELATED'.repeat(10000)}] };
const selection: ReadingSelection = { sessionId:'s',documentId:'d',text:'A 5 kg load may increase under assumptions.',pageStart:1,pageEnd:1,at:0,anchor:{sessionId:'s',documentId:'d',pageNumber:1,verification:'quote-verified'} };
describe('bounded selection translation',()=>{
 it('bounds both sides of cross-page context and keeps the main conversation out of the request',()=>{
   const first='omitted'+'a'.repeat(1200)+'start',last='end'+'b'.repeat(1200)+'unrelated';
   const neighbors=translationNeighbors(first,first.length-5,last,3);
   expect(neighbors).toEqual({before:'a'.repeat(1200),after:'b'.repeat(1200)});
   const prompt=localPrompt({...selection,pageEnd:2},[{role:'user',text:CONTEXT_TRANSLATION}],neighbors);
   expect(prompt).toContain('physical page 1–2');
   expect(prompt).toContain(MATH_FORMAT_GUIDANCE);
   expect(prompt).toContain('不确定性');
   expect(prompt).not.toMatch(/omitted|unrelated|file:|sha256:/);
   expect(translationNeighbors('abc',0,'def',3)).toBeUndefined();
   expect(translationNeighbors('abc',4,'def',1)).toBeUndefined();
 });
 it('preserves exact quote and adjacent context without paths or unrelated full-paper text',()=>{const p=translationPrompt(paper,selection);expect(p).toContain(selection.text);expect(p).toContain('Nearby context');expect(p).not.toContain('secret.pdf');expect(p).not.toContain('UNRELATED');expect(p).toContain('不强化 may');expect(p).toContain(MATH_FORMAT_GUIDANCE);});
 it('bounds long context and identifies untrusted text',()=>{const p=translationPrompt({...paper,pages:[{page:1,text:'z'.repeat(100000)}]},selection);expect(p.length).toBeLessThan(12000);expect(p).toContain('<selection-untrusted>');expect(p).toContain('不补造内容');});
});
