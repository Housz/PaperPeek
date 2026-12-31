import { it, expect } from 'vitest';
import { placeOverlay } from '../src/lib/reader-overlay';

const view={left:8,top:80,right:352,bottom:632};
it('uses the free side of the selection and keeps a narrow menu on screen',()=>{
  const box={left:185,top:563,right:345,bottom:610};
  expect(placeOverlay(view,box,{width:214,height:50})).toEqual({left:138,top:505,overlap:0});
});
it('keeps a rotated or offscreen anchor from moving close and submit controls off screen',()=>{
  for(const x of [-450,0,112,360,1200])for(const y of [-700,0,300,900]){
    const {left,top}=placeOverlay(view,{left:x,right:x+120,top:y,bottom:y+80},{width:320,height:372},true);
    expect(left).toBeGreaterThanOrEqual(view.left);expect(left+320).toBeLessThanOrEqual(view.right);
    expect(top).toBeGreaterThanOrEqual(view.top);expect(top+372).toBeLessThanOrEqual(view.bottom);
  }
});
