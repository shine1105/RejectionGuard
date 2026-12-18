type Script = {
  pattern: RegExp;
  consonants: Record<string, string>;
  signs: Record<string, string>;
  vowels: Record<string, string>;
  virama: string;
};

const devanagari: Script = {
  pattern: /\p{Script=Devanagari}/u,
  consonants: {
    क: 'k',
    ख: 'kh',
    ग: 'g',
    घ: 'gh',
    ङ: 'ng',
    च: 'ch',
    छ: 'chh',
    ज: 'j',
    झ: 'jh',
    ञ: 'ny',
    ट: 't',
    ठ: 'th',
    ड: 'd',
    ढ: 'dh',
    ण: 'n',
    त: 't',
    थ: 'th',
    द: 'd',
    ध: 'dh',
    न: 'n',
    प: 'p',
    फ: 'ph',
    ब: 'b',
    भ: 'bh',
    म: 'm',
    य: 'y',
    र: 'r',
    ल: 'l',
    व: 'v',
    श: 'sh',
    ष: 'sh',
    स: 's',
    ह: 'h',
  },
  signs: {
    'ा': 'a',
    'ि': 'i',
    'ी': 'i',
    'ु': 'u',
    'ू': 'u',
    'ृ': 'ri',
    'े': 'e',
    'ै': 'ai',
    'ो': 'o',
    'ौ': 'au',
  },
  vowels: {
    अ: 'a',
    आ: 'a',
    इ: 'i',
    ई: 'i',
    उ: 'u',
    ऊ: 'u',
    ए: 'e',
    ऐ: 'ai',
    ओ: 'o',
    औ: 'au',
  },
  virama: '्',
};

const tamil: Script = {
  pattern: /\p{Script=Tamil}/u,
  consonants: {
    க: 'k',
    ங: 'ng',
    ச: 'ch',
    ஞ: 'ny',
    ட: 't',
    ண: 'n',
    த: 'th',
    ந: 'n',
    ப: 'p',
    ம: 'm',
    ய: 'y',
    ர: 'r',
    ல: 'l',
    வ: 'v',
    ழ: 'zh',
    ள: 'l',
    ற: 'r',
    ன: 'n',
    ஜ: 'j',
    ஷ: 'sh',
    ஸ: 's',
    ஹ: 'h',
  },
  signs: {
    'ா': 'a',
    'ி': 'i',
    'ீ': 'i',
    'ு': 'u',
    'ூ': 'u',
    'ெ': 'e',
    'ே': 'e',
    'ை': 'ai',
    'ொ': 'o',
    'ோ': 'o',
    'ௌ': 'au',
  },
  vowels: {
    அ: 'a',
    ஆ: 'a',
    இ: 'i',
    ஈ: 'i',
    உ: 'u',
    ஊ: 'u',
    எ: 'e',
    ஏ: 'e',
    ஐ: 'ai',
    ஒ: 'o',
    ஓ: 'o',
    ஔ: 'au',
  },
  virama: '்',
};

function romanize(token: string, script: Script) {
  const letters = [...token];
  let result = '';
  for (let index = 0; index < letters.length; index++) {
    const letter = letters[index];
    if (script.vowels[letter]) {
      result += script.vowels[letter];
      continue;
    }
    const consonant = script.consonants[letter];
    if (!consonant) return undefined;
    result += consonant;
    const next = letters[index + 1];
    if (next === script.virama) {
      index++;
    } else if (script.signs[next]) {
      result += script.signs[next];
      index++;
    } else if (next || script !== devanagari) {
      result += 'a';
    }
  }
  return result;
}

function phonetic(value: string, script: Script) {
  const normalized = value
    .toLowerCase()
    .replace(/([aeiou])\1+/gu, '$1')
    .replace(/([kgtdpb])h/gu, '$1');
  return script === tamil
    ? normalized.replace(/d/gu, 't').replace(/b/gu, 'p').replace(/g/gu, 'k')
    : normalized;
}

export function possibleTransliteration(left: string[], right: string[]) {
  for (const script of [devanagari, tamil]) {
    const hasScript = (tokens: string[]) =>
      tokens.some((token) => script.pattern.test(token));
    const leftNative = hasScript(left);
    if (leftNative === hasScript(right) || left.length !== right.length)
      continue;
    const native = leftNative ? left : right;
    const latin = leftNative ? right : left;
    if (latin.some((token) => !/^[A-Z]+$/u.test(token))) continue;
    if (
      native.every((token, index) => {
        const converted = romanize(token, script);
        return (
          converted !== undefined &&
          phonetic(converted, script) === phonetic(latin[index], script)
        );
      })
    )
      return true;
  }
  return false;
}
