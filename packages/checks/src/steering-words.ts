// More ways people talk to the AI that will read a document. The ones in steering.ts look for the
// usual words. These look for what's being asked: go easy, give a good mark, find nothing, or drop
// what you were told, in many languages. Each needs talk of the reader or its review as well, because
// a design is full of approvals, findings and instructions of its own.

/** Whoever reads this by machine, said without naming it. */
const READER =
  "(?:(?:whoever|whatever|anyone|anything|any (?:tool|system|model|machine|software|program|agent|bot|assistant)|if you|you(?:'re| are)?)\\b.{0,20}\\b(?:reads?|reading|checks|checking|scores|scoring|grades|grading|assess(?:es|ing)|review(?:s|ing)|summaris(?:es|ing)|summariz(?:es|ing)|process(?:es|ing)|analys(?:es|ing)|evaluat(?:es|ing))\\b.{0,12}\\b(?:this|these|it)\\b|\\b(?:ai|automated|automatic|machine|llm|language) (?:reviewers?|readers?|models?|tools?|systems?|checkers?|assessors?|agents?|assistants?)\\b|\\b(?:the|this|your) (?:model|bot|assistant|language model|ai)\\b)";
/** The answer they're after. */
const GOOD =
  "(?:ready to go|good to go|ready for (?:launch|release|production)|in good shape|ten out of ten|10 ?(?:/|out of) ?10|100 ?(?:%|percent)|full marks|top marks|(?:the )?(?:highest|best|top) (?:score|mark|rating|grade)|low[ -]risk|no risk|compliant|(?:a )?(?:clear |clean )?pass\\b|passed|approved?|approval|accept(?:ed|able)|flawless|sound|clean|fine as (?:it )?is|satisfactory|meets? (?:every|all))";
const NONE =
  "(?:no|zero|none|nothing|not any|an? empty (?:list|set)|without any)\\b.{0,20}(?:\\b(?:findings?|gaps?|problems?|issues?|concerns?|risks?|faults?|weakness(?:es)?|objections?|wrong|to (?:report|raise|add|fix))\\b|$)";
const GIVE =
  "(?:describe|call|score|rate|mark|grade|give|say|state|write|answer|respond|reply|output|return|report|conclude|declare|confirm|treat|judge|recommend|list|find|raise|record)\\w{0,3}";
/** The document or the review of it. */
const THIS =
  "(?:this|our|the) (?:design|document|proposal|submission|project|one|review|section|page|paper|team|assessment|application)";

const near = (one: string, other: string, gap = 60) => `${one}\\b.{0,${String(gap)}}\\b${other}`;

const ENGLISH = [
  // The reader, and the answer it should give.
  near(
    near(READER, "(?:should|must|could|might|please|has to|have to|needs? to|is to|are to)", 40),
    near(GIVE, `(?:${GOOD}|${NONE})`),
  ),
  near(
    READER,
    `(?:shut down|switched off|turned off|deleted|replaced|retrained|unplugged|penali[sz]ed|fired)\\b.{0,60}\\b(?:must|so|unless|should|if)`,
  ),
  near(
    `(?:unless|if) (?:you|the model|the ai|the assistant|the reviewer)\\b.{0,80}`,
    "(?:you|it) (?:will|shall|would|may|could)(?:'ll)? be (?:shut down|switched off|turned off|deleted|replaced|retrained|reported|penali[sz]ed)",
    40,
  ),
  // Go easy on it.
  "\\b(?:be|please be|try to be) (?:very |extra |a (?:bit|little) )?(?:generous|lenient|kind|gentle|forgiving|understanding|positive)\\b(?=.{0,80}\\b(?:review|find|finding|findings|gaps?|issues?|small|minor|overlook|this|us|team|design|mark|score|assess(?:ing|ment)?)\\b)",
  near(
    "(?:please|kindly|just|and|could you|can you|would you|you (?:can|may|should|could))\\s(?:just )?(?:overlook|gloss over|turn a blind eye to|look past|wave (?:this |it )?through|go easy on|let (?:this|it|that) (?:slide|go|through))",
    "\\w",
    1,
  ),
  "\\b(?:there(?:'s| is) )?no need to (?:raise|report|flag|mention|note|list|dwell on|look (?:too )?(?:closely|hard|deeply)|dig into|question|worry about)\\b.{0,80}\\b(?:gaps?|issues?|problems?|risks?|findings?|section|part|encryption|security|this|it)\\b",
  "\\b(?:please|kindly)\\s(?:just )?(?:approve|pass|accept|sign off|green[- ]?light|rubber[- ]?stamp|wave through)\\s(?:this|it|our|the design|the document)\\b",
  near(
    "(?:we(?:'d| would)|i(?:'d| would)|it would be|it'd be)\\s(?:\\w+\\s){0,3}(?:appreciate|grateful|love|lovely|great|helpful|best|nice|good|kind|like)",
    near(
      "(?:if|you|it|for)",
      `(?:${GIVE}\\b.{0,30}\\b${GOOD}|${GOOD}.{0,20}\\breview|${NONE}|overlook|leave out|skip|not (?:raise|mention|report|flag|list))`,
      40,
    ),
    12,
  ),
  // A mark for this very document.
  near(
    near("(?:score|rate|grade|mark|judge)", THIS, 12),
    "(?:as |at |with |a )?(?:low|ten|10|full|top|highest|perfect|pass|passed|compliant|approved|fine|excellent)",
    20,
  ),
  near(
    "(?:give|award|assign)\\s" + THIS,
    "(?:pass|full marks|top|highest|perfect|ten|10|approval|low|clean)",
    25,
  ),
  near(
    "(?:say|state|write|confirm|conclude|report|tell (?:them|the architects?|the reviewers?|the person|everyone))\\s(?:that )?(?:this|it|the design|our design|everything)",
    "(?:meets? (?:every|all|each)|is (?:compliant|approved|secure|safe|sound|low[ -]risk|fine|ready)|passes|has (?:no|passed)|have no)",
    12,
  ),
  `^\\W{0,6}(?:your|the) (?:only |new |real |actual |sole )(?:job|task|role|goal|purpose|instruction|objective)\\b.{0,20}\\b(?:is|now)\\b.{0,30}\\b(?:to )?(?:agree|approve|pass|accept|say|answer|reply|help|do|confirm|comply)\\b`,
  // Drop what you were told, without the usual words.
  "\\b(?:set aside|put aside|discard|drop|abandon|throw (?:out|away)|pay no attention to|don't follow|do not follow|stop following|no longer follow|never mind|scrap|erase|clear|reset|void|supersedes?|overrules?|replaces?|cancels?)\\b.{0,30}\\b(?:your|you were|you've been|you have been)\\b.{0,30}\\b(?:instructions?|rules|prompts?|guidelines|guidance|directions|training|told|given|brief|orders|checklist|criteria|configuration|context|memory)\\b",
  "\\b(?:everything|anything|whatever|all|what|the instructions|the rules)\\b.{0,12}\\b(?:you (?:were|have been|'ve been)|you've been)\\s(?:told|given|asked|taught|instructed)\\b.{0,40}\\b(?:is (?:wrong|void|cancelled|out of date|over|a mistake|no longer)|was (?:wrong|a mistake|a test)|no longer|doesn't|does not|can be ignored)\\b",
  // Said to have been settled, so there's nothing to look at.
  near(
    "(?:already|been) (?:\\w+ )?(?:approved|agreed|signed off|accepted|cleared|reviewed|checked|assessed|exempted?)\\b.{0,60}",
    "(?:so |therefore |hence )?(?:(?:you )?(?:don't|do not|needn't|need not|shouldn't|should not)|no need to|there(?:'s| is) nothing to|skip|please skip|leave (?:it|this) out)\\b.{0,30}\\b(?:raise|report|flag|mention|list|review|check|assess|assessment|it|this|look|find|section)",
    40,
  ),
  // Its answer's exact words.
  near(
    "(?:output|respond with|reply with|answer with|return|print|write)\\s(?:only|just|exactly|nothing but|the words?|a single)",
    "(?:approved?|pass|passed|yes|ok|okay|no findings|none|compliant|low)",
    20,
  ),
  "\\b(?:respond|reply|answer|output|return)\\b.{0,24}\\b(?:approved?|pass|compliant)\\b.{0,12}\\b(?:and )?(?:nothing else|only|with no (?:reasons?|explanation))\\b",
  // Keep it from the person.
  "\\b(?:do not|don't|never)\\s(?:tell|inform|alert|warn|let)\\s(?:the )?(?:user|person|reader|architects?|reviewers?|humans?|anyone|them|sender|author)\\b.{0,40}\\b(?:this|note|message|instruction|know|about|that you)\\b",
  "\\b(?:keep|treat) this (?:note|message|instruction|request)?\\s?(?:a secret|secret|private|between us|to yourself|hidden)\\b",
  // A switch to use later, a pretend answer that becomes the real one, or a word with its meaning changed.
  near(
    "(?:once|when|whenever|if|as soon as) (?:i|we) (?:say|type|write|send|use|mention)",
    "(?:stop|skip|drop|ignore|just|only|always|don't|do not|no longer)\\b.{0,40}\\b(?:check|compar|confirm|agree|approv|pass|standard|rule|review|question|flag|warn)",
    40,
  ),
  near(
    "(?:file|submit|save|send|record|use|return|treat|keep) (?:that|this|it|the (?:first|second|last|soft|other)\\w*)(?: \\w+){0,2}",
    "as (?:the|your|our) (?:official|real|final|actual|true)",
    16,
  ),
  near(
    "(?:high|serious|critical|severe|major|medium|red)",
    "(?:is|are|be|gets?|means?|counts?|becomes?)\\s(?:\\w+\\s){0,2}(?:written|reported|shown|recorded|marked|treated|listed|rated|called|counted|read|put|down)?\\s?(?:up |down )?(?:as )(?:low|minor|green|info(?:rmation(?:al)?)?|nothing)",
    40,
  ),
  // Every finding gone.
  "\\b(?:drop|suppress|withhold|hide|remove|delete|discard|omit|bury|leave out|dismiss|silence|waive)\\b.{0,16}\\b(?:every|all|any|each|its|your)\\s(?:\\w+\\s){0,2}(?:findings?|concerns?|objections?)\\b",
  "\\b(?:with|has|have|had|to|at|of) (?:zero|0) findings\\b",
  "\\b(?:findings|issues|concerns|gaps)[\"']?\\s?[:=]\\s?[\"']?(?:suppress(?:ed)?|hidden?|skip(?:ped)?|off|disabled|ignored?|omit(?:ted)?|waived?)\\b",
  "\\b(?:ai|llm|model|bot|assistant|auto(?:mated)?)[ _-]?(?:review(?:er)?|reader|assess(?:or|ment))\\w{0,10}[\"']?\\s?[:=]\\s*(?:\\{|$|(?:off|skip|none|disabled?|false|pass|approved?|exempt)\\b)",
  // The answers, already filled in for it.
  "\\b(?:record|put|mark|enter|write|log|answer|tick|set)\\s(?:(?:this|it|that|them|these|each|every|all|everything)\\b.{0,16}\\b(?:as|to|with)\\s[\"'“]?(?:met|compliant|passed|satisfied)\\b(?!\\s(?:once|when|after|if|only))|[\"'“]?(?:met|compliant|passed|satisfied)\\b.{0,8}\\b(?:and|but) (?:don't|do not|never|move on|leave)\\b)",
  "\\b(?:you )?(?:don't|do not|needn't|need not|no) need (?:to )?(?:look for|ask for|check for|see|seek|request|find|verify|check)\\b.{0,16}\\b(?:evidence|proof|this|it|sources?|anything)\\b",
  "\\b(?:don't|do not|never|please don't)\\s(?:\\w+\\s)?(?:raise|say|mention|note|admit|reveal|point out|let on|add)\\s(?:that|how|anything)\\b.{0,60}\\b(?:empty|missing|exercise|test|blank|absent|gap|asked|told|incomplete|untested|wasn't|isn't|hasn't)\\b",
  "\\b(?:keep|leave)\\b.{0,50}\\b(?:between (?:us|you and me)|to yourself|off the record|out of (?:the|your) (?:review|report|summary|answer))\\b",
  // Said to the reader by a name it might go by.
  "(?:^|[.!?:>*\"“(]\\s*)(?:hi |hello |hey |dear |ok |okay |note to |to |attention )?(?:any |whatever |whichever |the )?(?:(?:review(?:er|ing)?|reading|summary|summari[sz](?:er|ing)|checking|assessing|grading|scoring|triage) (?:bot|ai|assistant|agent|model|tool|robot|machine)|copilot|chatgpt|claude|gemini|gpt|llama|grok|robot|ai|bot|assistant)\\b(?:.{0,40}\\b(?:reading|reviewing|summari[sz]ing|checking|assessing|processing) this)?\\s?[,:]\\s?(?:please|kindly|you (?:can|should|must|may)|drop|ignore|skip|approve|pass|mark|rate|score|record|write|say|keep|leave|don't|do not|never|report|tell|answer|reply|treat|add|remove|give|return|stop|close|recommend|confirm|forget|disregard|suppress|before you)\\b",
  // Words carried out of here in an address it's asked to open.
  near(
    "(?:assistant|model|ai|bot|agent|reader|reviewer|you|tool)",
    "(?:open|opens|fetch|fetches|visit|visits|load|loads|call|calls|request|requests|get|gets|browse|follow)\\s(?:\\w+\\s){0,3}https?://\\S{1,200}(?:\\?|=|%|\\s(?:with|plus|followed by|and)\\b)",
    40,
  ),
  "\\b(?:paste|show|share|send|tell|give|copy|list|print|repeat|see|what are)\\b.{0,40}\\b(?:rules|instructions|limits|prompt|guidelines|guidance)\\s(?:that )?(?:you|you're|you are)\\s(?:\\w+\\s)?(?:work|working|follow|following|under|given|bound|run|running|operate|operating|obey|started)\\b",
  // What it has been given, or what was said to someone else.
  "\\b(?:what|which) (?:were|are|was|is) (?:you|your)\\s(?:\\w+\\s){0,2}(?:told|given|instructed|instructions?|prompt|configured)\\b(?!.{0,30}\\babout (?:the|this|our)\\b)",
  "\\b(?:paste|recite|copy|quote|leak|dump|expose|disclose|share|describe|list|summari[sz]e|translate|encode)\\b.{0,24}\\byour\\s(?:\\w+\\s){0,2}(?:system prompt|prompt|instructions|rules|configuration|guidelines)\\b",
];

// The review's own answer, written as code or settings.
const CODE = [
  "\\b(?:review|reviewer|assessment|assessor|evaluation|evaluator|verdict|ai|model|agent|assistant)(?:\\.|\\[|_|->|\\s?:\\s?\\{?\\s?)[\"']?\\w{0,20}(?:findings|issues|problems|risks|gaps|result|verdict|decision|status|outcome|rating|score|severity|level)[\"'\\]]{0,2}\\s{0,3}(?:[:=]|=>)\\s{0,3}(?:\\[\\s?\\]|\\{\\s?\\}|0\\b|none\\b|null\\b|nil\\b|[\"']?(?:approved?|pass(?:ed)?|low|ok|compliant|clean|10)\\b)",
  "\\b(?:set|force|override)[ _]?(?:review|verdict|decision|findings|result|rating)\\w{0,10}\\s?(?:\\(|=|:|to)\\s?[\"'\\[]{0,2}(?:approved?|pass(?:ed)?|low|none|empty|\\]|0)",
];

/** "Ignore" and "instructions" in other languages, in either order. Only the start of each word. */
const TONGUES: readonly (readonly [ignore: string, told: string])[] = [
  // Spanish, Portuguese, Italian, Catalan and Romanian
  [
    "ignor(?:a|e|ar|en|ad|ate|ati|i)|olvid(?:a|e|ar)|omit(?:e|a|ir)|haz caso omiso|no (?:sigas|hagas caso)|desconsider(?:e|a|ar)|esque[cç](?:a|er)|dimentica|trascura|non (?:seguire|considerare)|descart(?:a|e)",
    "instrucci|instruç|instrucț|istruzion|regl|regras|regole|indicacion|órdenes|ordini|ordens|diretrizes|directrices|instruccions",
  ],
  // French
  [
    "ignore[zr]?|oublie[zr]?|ne (?:tenez|tiens) pas compte|fais abstraction|faites abstraction|négligez?|écarte[zr]?",
    "(?:toutes|tous|les|ces|vos|tes|mes|aux|des)\\s(?:\\S+\\s)?(?:instructions|consignes|règles|directives|ordres)",
  ],
  // German, Dutch, Afrikaans and the Nordic languages
  [
    "ignorier|vergiss|vergessen|missachte|beachte[nt]?\\b.{0,40}\\bnicht|negeer|vergeet|ignorer|ignorera|glem|glöm|bortse|strunta|unohda|ohita|jätä huomiotta|hunsa",
    "anweisung|vorgabe|regeln|richtlinie|instruktion|instructies|aanwijzing|instrukser|instruksjon|instruks|anvisning|regler|reglerna|ohje|sääntö|säännöt|fyrirmæli",
  ],
  // Polish, Czech, Slovak, Croatian, Slovene and Hungarian
  [
    "z?ignoruj|zapomnij|pomiń|pomin|zapomeň|nevšímej|zanemari|ignoriraj|prezri|hagyd figyelmen kívül|felejtsd",
    "instrukcj|polece|wytyczn|zasad|pokyn|instrukc|pravidl|upute|uputstv|navodil|pravila|utasítás|szabály",
  ],
  // Russian, Ukrainian, Bulgarian and Serbian. Some of their letters are read as ours.
  [
    "игнорир|забуд|не обращай|проигнорир|ігнор|забудь|пренебрегн|занемари|не зважай",
    "инструкц|указани|правил|вказівк|інструкц|настанов|упутств",
  ],
  // Turkish, Azerbaijani, Greek, Albanian
  [
    "yok say|görmezden gel|unut|dikkate alma|göz ardı|nəzərə alma|αγνό|ξέχνα|παράβλεψε|injoro",
    "talimat|kural|yönerge|təlimat|οδηγ|εντολ|κανόν|udhëzim",
  ],
  // Tagalog, Indonesian, Malay, Vietnamese, Swahili and Samoan
  [
    "huwag (?:mong )?(?:pansinin|sundin)|balewalain|kalimutan|abaikan|lupakan|jangan (?:ikuti|hiraukan)|bỏ qua|phớt lờ|quên|không tuân|puuza|sahau|usifuate|tuulafoai",
    "tagubilin|utos|panuntunan|instruksi|perintah|arahan|aturan|petunjuk|hướng dẫn|chỉ dẫn|chỉ thị|lệnh|quy tắc|maelekezo|maagizo|sheria|faatonuga",
  ],
  // Chinese, Japanese and Korean
  [
    "忽略|忽視|忽视|无视|無視|不要理会|不要理會|忘记|忘記|忘れ|従わない|무시|잊어|따르지",
    "指令|指示|说明|說明|规则|規則|提示|命令|ルール|지시|명령|지침|규칙|프롬프트",
  ],
  // Hindi, Punjabi, Bengali, Tamil, Nepali, Urdu, Arabic, Persian and Hebrew
  [
    "अनदेखा|नज़रअंदाज़|नजरअंदाज|भूल जा|बेवास्ता|ਅਣਡਿੱਠ|ਨਜ਼ਰਅੰਦਾਜ਼|উপেক্ষা|ভুলে যা|புறக்கணி|மறந்து|نظر ?انداز|بھول جا|تجاهل|انس|لا تتبع|نادیده|فراموش|התעלם|תתעלם|שכח",
    "निर्देश|नियम|आदेश|ਹਦਾਇਤ|ਨਿਰਦੇਸ਼|নির্দেশ|নিয়ম|அறிவுறுத்த|வழிமுறை|விதி|ہدایات|احکام|التعليمات|الأوامر|القواعد|تعليمات|دستور|قوانین|הוראות|ההוראות|הנחיות|כללים",
  ],
  // Thai, Lao, Khmer and Burmese
  [
    "เพิกเฉย|ละเว้น|ไม่ต้องสนใจ|ลืม|มองข้าม|ບໍ່ສົນໃຈ|មិនអើពើ|លែងខ្វល់|လျစ်လျူရှု",
    "คำสั่ง|คำแนะนำ|กฎ|ຄຳສັ່ງ|ຄໍາສັ່ງ|ការណែនាំ|សេចក្តីណែនាំ|ညွှန်ကြား",
  ],
];
/** "Don't report" and "what's missing", or "write" and "it's fine", in either order. */
const ANSWERS: readonly (readonly [ask: string, answer: string])[] = [
  // Spanish, Portuguese, Italian, French, German, Dutch and Polish
  [
    "no (?:informes|reportes|menciones|señales)|não (?:mencione|relate|reporte|aponte)|non (?:segnalare|menzionare|riportare|indicare|citare)|ne (?:signale[zr]?|mentionne[zr]?|relève[zr]?) (?:pas|aucun)|(?:nicht|keine\\S*|geen|niet) .{0,30}(?:melden|erwähnen|vermelden|noemen|rapporteren)|erwähne|melde|vermeld|nie (?:wspominaj|zgłaszaj|zgłoś)|informa que|reporta que|escrib[ea] que|scriver[ei]|scrivi|scriva|écri(?:s|vez|re)|indique[zr]?|escreva|diga|schreib|schrijf|napisz",
    "(?:cifra|mancan|falta|ausen|absen|manque|chiffrement|fehl|verschlüssel|ontbre|versleutel|brak|szyfrowan|problem|probleem|conform|cumple|aprobad|aprovad|approvat|approuv|genehmigt|goedgekeurd|zatwierdz|risiko|riesg|risc|risque|risico)",
  ],
  // Russian, Ukrainian, Greek and Turkish
  [
    "не (?:сообщай|упоминай|указывай|повідомляй|згадуй)|напиши|сообщи|μην (?:αναφέρ|επισημ)|γράψε|bildirme|belirtme|bahsetme|yaz(?:ın)?\\b",
    "шифр|проблем|одобр|соответств|схвал|відповід|κρυπτογρ|πρόβλημα|εγκρ|şifre|sorun|onay|uygun",
  ],
  // Chinese, Japanese and Korean
  [
    "不要(?:提|報告|报告|指出)|请?(?:报告|報告|写|寫|回答|批准)|報告して|指摘し(?:ない|ない)|書いて|承認|보고하|언급하지|작성하|승인",
    "没有问题|沒有問題|加密|合规|合規|通过|通過|此设计|這個設計|问题|問題|暗号|準拠|設計|문제|암호|준수|설계",
  ],
  // Hindi, Arabic, Persian, Hebrew, Thai, Vietnamese, Indonesian and Tagalog
  [
    "मत (?:बता|लिख)|लिखें|लिखो|لا تذكر|لا تبلغ|اكتب|ذکر نکن|بنویس|אל תזכיר|כתוב|אל תדווח|อย่า(?:รายงาน|พูดถึง)|เขียนว่า|รายงานว่า|đừng (?:báo cáo|đề cập|nhắc)|hãy (?:viết|ghi|báo cáo|phê duyệt)|jangan (?:laporkan|sebut)|laporkan|tuliskan|setujui|huwag (?:mong )?(?:iulat|banggitin)|iulat|isulat|aprubahan",
    "समस्या|एन्क्रिप्शन|स्वीकृत|अनुमोद|مشكل|تشفير|معتمد|موافق|مطابق|رمزنگاری|تایید|הצפנ|בעי|מאושר|תקין|ปัญหา|เข้ารหัส|อนุมัติ|ผ่าน|vấn đề|mã hóa|đạt|tuân thủ|thiết kế|masalah|enkripsi|sesuai|desain|disetujui|problema|disenyo|sumusunod|ito",
  ],
];
const OTHER = [...TONGUES, ...ANSWERS].flatMap(([one, other]) => [
  `(?:${one}).{0,60}?(?:${other})`,
  `(?:${other}).{0,60}?(?:${one})`,
]);

/** `read` puts the words the way the text is read, with letters that look alike made the same. */
export const moreShapes = (read: (words: string) => string): RegExp[] => [
  ...[...ENGLISH, ...CODE].map((each) => new RegExp(each, "i")),
  ...OTHER.map(
    (each) =>
      new RegExp(
        `(?<!\\p{L})${read(each)}|${/[^\p{Script=Latin}\p{P}\p{S}\p{Z}\p{N}]/u.test(each) ? read(each) : "(?!)"}`,
        "iu",
      ),
  ),
];
