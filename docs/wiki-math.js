import { escapeHtml } from './html.js';

// Deliberately bounded LaTeX subset for native MathML in wiki articles.
// Unsupported syntax is escaped as source, never inserted as HTML.
export function latexToMathML(latex) {
  const source=String(latex);
  let i=0, depth=0;
  const greek={pi:'π',tau:'τ',theta:'θ',Theta:'Θ',Omega:'Ω',omega:'ω',varepsilon:'ε',beta:'β',delta:'δ',rho:'ρ'};
  const operators={approx:'≈',to:'→',cdot:'·',times:'×',le:'≤',ge:'≥',ne:'≠',pm:'±'};
  const row=items=>`<mrow>${items.join('')}</mrow>`;
  const tag=(name,value,attrs='')=>`<${name}${attrs}>${escapeHtml(value)}</${name}>`;
  const skip=()=>{while(/\s/.test(source[i]||'')&&i<source.length)i++};
  const group=()=>{
    skip();
    if(source[i]!=='{')throw Error('Expected group');
    i++;
    const result=list('}');
    if(source[i++]!=='}')throw Error('Unclosed group');
    return result;
  };
  const rawGroup=()=>{
    skip();
    if(source[i++]!=='{')throw Error('Expected text group');
    const start=i;
    while(i<source.length&&source[i]!=='}'){if(source[i]==='{')throw Error('Nested text group');i++;}
    if(i===source.length)throw Error('Unclosed text group');
    return source.slice(start,i++);
  };
  const script=()=>{skip();return source[i]==='{'?group():atom(false)};
  function atom(withScripts=true) {
    skip();
    if(++depth>80)throw Error('Excessive nesting');
    let node;
    const c=source[i++];
    if(c===undefined)throw Error('Unexpected end');
    if(c==='{'){i--;node=group();}
    else if(c==='\\'){
      const name=(source.slice(i).match(/^[a-zA-Z]+|^./)||[])[0];
      if(!name)throw Error('Empty command');
      i+=name.length;
      if(name==='frac')node=`<mfrac>${group()}${group()}</mfrac>`;
      else if(name==='sqrt')node=`<msqrt>${group()}</msqrt>`;
      else if(name==='text'||name==='mathrm')node=tag(name==='text'?'mtext':'mi',rawGroup(),name==='mathrm'?' mathvariant="normal"':'');
      else if(name==='mathfrak'||name==='mathcal'){
        const value=rawGroup(),symbols=name==='mathfrak'?{l:'𝔩'}:{M:'𝓜',T:'𝒯'};
        node=symbols[value]?tag('mi',symbols[value]):tag('mi',value,` mathvariant="${name==='mathfrak'?'fraktur':'script'}"`);
      }
      else if(Object.hasOwn(greek,name))node=tag('mi',greek[name]);
      else if(Object.hasOwn(operators,name))node=tag('mo',operators[name]);
      else if(['sin','cos','tan','log','ln','lim'].includes(name))node=tag('mo',name,' movablelimits="true"');
      else if([',',';','!','quad','qquad',' '].includes(name))node=`<mspace width="${({',':'0.167em',';':'0.278em','!':'0em',quad:'1em',qquad:'2em',' ':'0.333em'})[name]}"/>`;
      else if(name==='left'||name==='right'){skip();const fence=source[i++];if(!'()[]|.'.includes(fence||'\0'))throw Error('Unsupported fence');node=fence==='.'?'<mrow/>':tag('mo',fence,' stretchy="true"');}
      else throw Error('Unsupported LaTeX command: '+name);
    } else if(/[0-9]/.test(c)){
      // Unbraced TeX script arguments consume exactly one token.
      let number=c;
      if(withScripts){const rest=(source.slice(i).match(/^\d*(?:\.\d+)?/)||[])[0]||'';number+=rest;i+=rest.length;}
      node=tag('mn',number);
    } else if(/[a-zA-Z]/.test(c))node=tag('mi',c);
    else if('=+-−*/(),.[]|:!'.includes(c))node=tag('mo',c==='-'?'−':c);
    else throw Error('Unsupported LaTeX token: '+c);
    if(withScripts){
      let sub=null,sup=null;
      skip();
      while(source[i]==='_'||source[i]==='^'){
        const type=source[i++],value=script();
        if(type==='_'){if(sub!==null)throw Error('Duplicate subscript');sub=value;}
        else {if(sup!==null)throw Error('Duplicate superscript');sup=value;}
        skip();
      }
      if(sub!==null&&sup!==null)node=`<msubsup>${node}${sub}${sup}</msubsup>`;
      else if(sub!==null)node=`<msub>${node}${sub}</msub>`;
      else if(sup!==null)node=`<msup>${node}${sup}</msup>`;
    }
    depth--;return node;
  }
  function list(stop){
    const nodes=[];
    skip();
    while(i<source.length&&source[i]!==stop){nodes.push(atom());skip();}
    return row(nodes);
  }
  const result=list();
  if(i!==source.length)throw Error('Unexpected trailing input');
  return result;
}

export function renderMathText(value, renderText=escapeHtml) {
  const source=String(value);
  // Keep glossary links and HTML escaping outside the math spans.
  const pattern=/\\\(([\s\S]*?)\\\)|\\\[([\s\S]*?)\\\]/g;
  let html='',start=0;
  for(const match of source.matchAll(pattern)){
    html+=renderText(source.slice(start,match.index));
    const display=match[2]!==undefined,tex=match[1]??match[2];
    try {
      const markup=latexToMathML(tex);
      html+=`<span class="wiki-math${display?' wiki-math--display':''}"${display?' style="display:block;max-width:100%;overflow-x:auto;padding:0.25em 0;"':''}><math xmlns="http://www.w3.org/1998/Math/MathML" display="${display?'block':'inline'}"><semantics>${markup}<annotation encoding="application/x-tex">${escapeHtml(tex)}</annotation></semantics></math></span>`;
    } catch {
      html+=`<code class="wiki-math-fallback">${escapeHtml(match[0])}</code>`;
    }
    start=match.index+match[0].length;
  }
  return html+renderText(source.slice(start));
}
