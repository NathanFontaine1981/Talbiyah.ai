import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import html2canvas from 'html2canvas';

// Extend jsPDF type to include autoTable
declare module 'jspdf' {
  interface jsPDF {
    autoTable: typeof autoTable;
    lastAutoTable: { finalY: number };
  }
}

export type TemplateType = 'quran' | 'arabic' | 'reverts';

export interface InsightMetadata {
  title: string;
  templateType: TemplateType;
  teacherName: string;
  studentName?: string;
  lessonDate: string;
  durationMinutes?: number;
  tags?: string[];
}

export interface QuranInsightContent {
  lessonSummary: string;
  versesCovered: {
    surah: string;
    ayahRange: string;
  };
  tajweedPoints: Array<{
    rule: string;
    explanation: string;
    examples?: string[];
  }>;
  vocabulary: Array<{
    arabic: string;
    transliteration: string;
    meaning: string;
    root?: string;
  }>;
  tafsirPoints: string[];
  memorizationProgress: {
    versesReviewed: string;
    newVerses: string;
    notes?: string;
  };
  practiceRecommendations: string[];
  nextLessonPreview?: string;
}

export interface ArabicInsightContent {
  lessonSummary: string;
  vocabulary: Array<{
    arabic: string;
    transliteration: string;
    english: string;
    wordType: string;
    exampleSentence?: string;
  }>;
  grammarPoints: Array<{
    topic: string;
    explanation: string;
    examples: Array<{ arabic: string; english: string }>;
    commonMistakes?: string;
  }>;
  conversationPhrases: Array<{
    arabic: string;
    transliteration: string;
    english: string;
    context?: string;
  }>;
  commonMistakes: Array<{
    mistake: string;
    correction: string;
  }>;
  homeworkExercises: Array<{
    task: string;
    type: string;
  }>;
  recommendedResources: Array<{
    title: string;
    type: string;
    description?: string;
  }>;
}

export interface RevertsInsightContent {
  topicSummary: string;
  keyConcepts: Array<{
    concept: string;
    explanation: string;
    importance?: string;
    arabicTerm?: string;
    transliteration?: string;
  }>;
  practicalApplications: Array<{
    topic: string;
    howTo: string;
    tips?: string;
  }>;
  questionsAnswered: Array<{
    question: string;
    answer: string;
    additionalNotes?: string;
  }>;
  quranReferences: Array<{
    surah: string;
    ayah: string;
    arabic?: string;
    translation: string;
    context?: string;
  }>;
  hadithReferences: Array<{
    text: string;
    source: string;
    context?: string;
  }>;
  actionItems: Array<{
    action: string;
    frequency: string;
    tips?: string;
  }>;
  recommendedReading: Array<{
    title: string;
    author?: string;
    description?: string;
  }>;
  encouragementNote?: string;
}

type InsightContent = QuranInsightContent | ArabicInsightContent | RevertsInsightContent;

// Colors
const COLORS = {
  primary: [6, 182, 212] as [number, number, number],      // Cyan #06B6D4
  secondary: [59, 130, 246] as [number, number, number],   // Blue #3B82F6
  dark: [15, 23, 42] as [number, number, number],          // Slate-900
  text: [51, 65, 85] as [number, number, number],          // Slate-700
  lightText: [100, 116, 139] as [number, number, number],  // Slate-500
  background: [248, 250, 252] as [number, number, number], // Slate-50
  white: [255, 255, 255] as [number, number, number],
  success: [34, 197, 94] as [number, number, number],      // Green
  warning: [234, 179, 8] as [number, number, number],      // Yellow
  purple: [168, 85, 247] as [number, number, number],      // Purple for reverts
};

const TEMPLATE_COLORS = {
  quran: COLORS.success,
  arabic: COLORS.secondary,
  reverts: COLORS.purple,
};

const TEMPLATE_NAMES = {
  quran: 'Quran Lesson Insights',
  arabic: 'Arabic Language Insights',
  reverts: 'New Muslim Class Insights',
};

const SECTION_ICONS = {
  summary: '📝',
  verses: '📖',
  tajweed: '🎙️',
  vocabulary: '📚',
  tafsir: '💡',
  memorization: '📈',
  practice: '✏️',
  next: '➡️',
  grammar: '📐',
  conversation: '💬',
  mistakes: '⚠️',
  homework: '📝',
  resources: '🔗',
  concepts: '🕌',
  practical: '🛠️',
  questions: '❓',
  quran: '📖',
  hadith: '📜',
  actions: '✅',
  reading: '📚',
  encouragement: '💚',
};

export function generateInsightsPDF(
  metadata: InsightMetadata,
  content: InsightContent
): jsPDF {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 20;
  const contentWidth = pageWidth - margin * 2;
  let yPos = margin;

  const accentColor = TEMPLATE_COLORS[metadata.templateType];

  // Helper functions
  const addNewPage = () => {
    doc.addPage();
    yPos = margin;
    addFooter();
  };

  const checkPageBreak = (neededHeight: number) => {
    if (yPos + neededHeight > pageHeight - 25) {
      addNewPage();
      return true;
    }
    return false;
  };

  const addFooter = () => {
    const pageNum = doc.getNumberOfPages();
    doc.setFontSize(9);
    doc.setTextColor(...COLORS.lightText);
    doc.text(
      `Generated by Talbiyah.ai | www.talbiyah.ai`,
      pageWidth / 2,
      pageHeight - 10,
      { align: 'center' }
    );
    doc.text(`Page ${pageNum}`, pageWidth - margin, pageHeight - 10, {
      align: 'right',
    });
  };

  // Draw header
  const drawHeader = () => {
    // Gradient-like header background
    doc.setFillColor(...accentColor);
    doc.rect(0, 0, pageWidth, 45, 'F');

    // Logo text
    doc.setTextColor(...COLORS.white);
    doc.setFontSize(24);
    doc.setFont('helvetica', 'bold');
    doc.text('Talbiyah.ai', margin, 18);

    // Subtitle
    doc.setFontSize(12);
    doc.setFont('helvetica', 'normal');
    doc.text(TEMPLATE_NAMES[metadata.templateType], margin, 28);

    // Title and date on right
    doc.setFontSize(10);
    doc.text(metadata.title, pageWidth - margin, 18, { align: 'right' });
    doc.text(
      formatDate(metadata.lessonDate),
      pageWidth - margin,
      26,
      { align: 'right' }
    );

    // Teacher info
    if (metadata.teacherName) {
      doc.text(`Teacher: ${metadata.teacherName}`, pageWidth - margin, 34, {
        align: 'right',
      });
    }

    yPos = 55;
  };

  const drawSectionHeader = (title: string, icon: string) => {
    checkPageBreak(15);

    doc.setFillColor(...COLORS.background);
    doc.roundedRect(margin, yPos, contentWidth, 10, 2, 2, 'F');

    doc.setTextColor(...accentColor);
    doc.setFontSize(12);
    doc.setFont('helvetica', 'bold');
    doc.text(`${icon} ${title}`, margin + 3, yPos + 7);

    yPos += 14;
  };

  const drawParagraph = (text: string, indent = 0) => {
    doc.setTextColor(...COLORS.text);
    doc.setFontSize(10);
    doc.setFont('helvetica', 'normal');

    const lines = doc.splitTextToSize(text, contentWidth - indent);
    const lineHeight = 5;
    const neededHeight = lines.length * lineHeight;

    checkPageBreak(neededHeight);

    doc.text(lines, margin + indent, yPos);
    yPos += neededHeight + 3;
  };

  const drawBulletPoint = (text: string, bulletChar = '•') => {
    doc.setTextColor(...COLORS.text);
    doc.setFontSize(10);
    doc.setFont('helvetica', 'normal');

    const bulletIndent = 5;
    const textIndent = 10;
    const lines = doc.splitTextToSize(text, contentWidth - textIndent);
    const lineHeight = 5;
    const neededHeight = lines.length * lineHeight;

    checkPageBreak(neededHeight);

    doc.setTextColor(...accentColor);
    doc.text(bulletChar, margin + bulletIndent, yPos);
    doc.setTextColor(...COLORS.text);
    doc.text(lines, margin + textIndent, yPos);

    yPos += neededHeight + 2;
  };

  const drawKeyValuePair = (key: string, value: string) => {
    checkPageBreak(8);

    doc.setTextColor(...COLORS.lightText);
    doc.setFontSize(9);
    doc.setFont('helvetica', 'bold');
    doc.text(key + ':', margin + 5, yPos);

    doc.setTextColor(...COLORS.text);
    doc.setFont('helvetica', 'normal');
    doc.text(value, margin + 40, yPos);

    yPos += 6;
  };

  const drawHighlightBox = (text: string, bgColor = COLORS.background) => {
    const lines = doc.splitTextToSize(text, contentWidth - 10);
    const lineHeight = 5;
    const boxHeight = lines.length * lineHeight + 8;

    checkPageBreak(boxHeight);

    doc.setFillColor(...bgColor);
    doc.roundedRect(margin, yPos, contentWidth, boxHeight, 3, 3, 'F');

    doc.setTextColor(...COLORS.text);
    doc.setFontSize(10);
    doc.setFont('helvetica', 'italic');
    doc.text(lines, margin + 5, yPos + 6);

    yPos += boxHeight + 5;
  };

  const drawTable = (
    headers: string[],
    rows: string[][],
    columnWidths?: number[]
  ) => {
    checkPageBreak(30);

    autoTable(doc, {
      startY: yPos,
      head: [headers],
      body: rows,
      margin: { left: margin, right: margin },
      headStyles: {
        fillColor: accentColor,
        textColor: COLORS.white,
        fontStyle: 'bold',
        fontSize: 9,
      },
      bodyStyles: {
        textColor: COLORS.text,
        fontSize: 9,
      },
      alternateRowStyles: {
        fillColor: COLORS.background,
      },
      columnStyles: columnWidths
        ? Object.fromEntries(
            columnWidths.map((w, i) => [i, { cellWidth: w }])
          )
        : {},
      didDrawPage: () => {
        addFooter();
      },
    });

    yPos = doc.lastAutoTable.finalY + 8;
  };

  // Main rendering
  drawHeader();
  addFooter();

  // Student name if personalized
  if (metadata.studentName) {
    doc.setTextColor(...COLORS.text);
    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    doc.text(`Prepared for: ${metadata.studentName}`, margin, yPos);
    yPos += 8;
  }

  // Duration and tags
  if (metadata.durationMinutes || (metadata.tags && metadata.tags.length > 0)) {
    doc.setTextColor(...COLORS.lightText);
    doc.setFontSize(9);
    let infoText = '';
    if (metadata.durationMinutes) {
      infoText += `Duration: ${metadata.durationMinutes} minutes`;
    }
    if (metadata.tags && metadata.tags.length > 0) {
      if (infoText) infoText += ' | ';
      infoText += `Topics: ${metadata.tags.join(', ')}`;
    }
    doc.text(infoText, margin, yPos);
    yPos += 8;
  }

  // Render content based on template type
  switch (metadata.templateType) {
    case 'quran':
      renderQuranContent(
        content as QuranInsightContent,
        drawSectionHeader,
        drawParagraph,
        drawBulletPoint,
        drawKeyValuePair,
        drawTable,
        drawHighlightBox
      );
      break;
    case 'arabic':
      renderArabicContent(
        content as ArabicInsightContent,
        drawSectionHeader,
        drawParagraph,
        drawBulletPoint,
        drawTable,
        drawHighlightBox
      );
      break;
    case 'reverts':
      renderRevertsContent(
        content as RevertsInsightContent,
        drawSectionHeader,
        drawParagraph,
        drawBulletPoint,
        drawTable,
        drawHighlightBox
      );
      break;
  }

  return doc;
}

function renderQuranContent(
  content: QuranInsightContent,
  drawSectionHeader: (title: string, icon: string) => void,
  drawParagraph: (text: string, indent?: number) => void,
  drawBulletPoint: (text: string, bulletChar?: string) => void,
  drawKeyValuePair: (key: string, value: string) => void,
  drawTable: (headers: string[], rows: string[][], columnWidths?: number[]) => void,
  drawHighlightBox: (text: string) => void
) {
  // Lesson Summary
  if (content.lessonSummary) {
    drawSectionHeader('Lesson Summary', SECTION_ICONS.summary);
    drawHighlightBox(content.lessonSummary);
  }

  // Verses Covered
  if (content.versesCovered?.surah) {
    drawSectionHeader('Verses Covered', SECTION_ICONS.verses);
    drawKeyValuePair('Surah', content.versesCovered.surah);
    drawKeyValuePair('Ayaat', content.versesCovered.ayahRange);
  }

  // Tajweed Points
  if (content.tajweedPoints?.length > 0) {
    drawSectionHeader('Tajweed Points Learned', SECTION_ICONS.tajweed);
    content.tajweedPoints.forEach((point) => {
      drawBulletPoint(`${point.rule}: ${point.explanation}`);
      if (point.examples?.length) {
        point.examples.forEach((ex) => drawParagraph(`Example: ${ex}`, 15));
      }
    });
  }

  // Vocabulary
  if (content.vocabulary?.length > 0) {
    drawSectionHeader('New Vocabulary', SECTION_ICONS.vocabulary);
    const headers = ['Arabic', 'Transliteration', 'Meaning', 'Root'];
    const rows = content.vocabulary.map((v) => [
      v.arabic,
      v.transliteration,
      v.meaning,
      v.root || '-',
    ]);
    drawTable(headers, rows, [35, 40, 60, 25]);
  }

  // Tafsir Points
  if (content.tafsirPoints?.length > 0) {
    drawSectionHeader('Key Tafsir Points', SECTION_ICONS.tafsir);
    content.tafsirPoints.forEach((point) => {
      drawBulletPoint(point, '💡');
    });
  }

  // Memorisation Progress
  if (content.memorizationProgress) {
    drawSectionHeader('Memorisation Progress', SECTION_ICONS.memorization);
    drawKeyValuePair('Reviewed', content.memorizationProgress.versesReviewed);
    drawKeyValuePair('New Verses', content.memorizationProgress.newVerses);
    if (content.memorizationProgress.notes) {
      drawParagraph(`Notes: ${content.memorizationProgress.notes}`, 5);
    }
  }

  // Practice Recommendations
  if (content.practiceRecommendations?.length > 0) {
    drawSectionHeader('Practice Recommendations', SECTION_ICONS.practice);
    content.practiceRecommendations.forEach((rec, i) => {
      drawBulletPoint(rec, `${i + 1}.`);
    });
  }

  // Next Lesson Preview
  if (content.nextLessonPreview) {
    drawSectionHeader('Next Lesson Preview', SECTION_ICONS.next);
    drawParagraph(content.nextLessonPreview);
  }
}

function renderArabicContent(
  content: ArabicInsightContent,
  drawSectionHeader: (title: string, icon: string) => void,
  drawParagraph: (text: string, indent?: number) => void,
  drawBulletPoint: (text: string, bulletChar?: string) => void,
  drawTable: (headers: string[], rows: string[][], columnWidths?: number[]) => void,
  drawHighlightBox: (text: string) => void
) {
  // Lesson Summary
  if (content.lessonSummary) {
    drawSectionHeader('Lesson Summary', SECTION_ICONS.summary);
    drawHighlightBox(content.lessonSummary);
  }

  // Vocabulary Table
  if (content.vocabulary?.length > 0) {
    drawSectionHeader('New Vocabulary', SECTION_ICONS.vocabulary);
    const headers = ['Arabic', 'Transliteration', 'English', 'Type'];
    const rows = content.vocabulary.map((v) => [
      v.arabic,
      v.transliteration,
      v.english,
      v.wordType,
    ]);
    drawTable(headers, rows, [35, 40, 50, 30]);
  }

  // Grammar Points
  if (content.grammarPoints?.length > 0) {
    drawSectionHeader('Grammar Points Covered', SECTION_ICONS.grammar);
    content.grammarPoints.forEach((point) => {
      drawBulletPoint(`${point.topic}: ${point.explanation}`, '📐');
      point.examples?.forEach((ex) => {
        drawParagraph(`${ex.arabic} → ${ex.english}`, 15);
      });
      if (point.commonMistakes) {
        drawParagraph(`⚠️ Common mistake: ${point.commonMistakes}`, 10);
      }
    });
  }

  // Conversation Phrases
  if (content.conversationPhrases?.length > 0) {
    drawSectionHeader('Conversation Phrases', SECTION_ICONS.conversation);
    const headers = ['Arabic', 'Transliteration', 'English'];
    const rows = content.conversationPhrases.map((p) => [
      p.arabic,
      p.transliteration,
      p.english,
    ]);
    drawTable(headers, rows, [50, 50, 60]);
  }

  // Common Mistakes
  if (content.commonMistakes?.length > 0) {
    drawSectionHeader('Common Mistakes to Avoid', SECTION_ICONS.mistakes);
    content.commonMistakes.forEach((m) => {
      drawBulletPoint(`❌ ${m.mistake} → ✅ ${m.correction}`);
    });
  }

  // Homework
  if (content.homeworkExercises?.length > 0) {
    drawSectionHeader('Homework / Practice Exercises', SECTION_ICONS.homework);
    content.homeworkExercises.forEach((hw, i) => {
      drawBulletPoint(`${hw.task} (${hw.type})`, `${i + 1}.`);
    });
  }

  // Resources
  if (content.recommendedResources?.length > 0) {
    drawSectionHeader('Recommended Resources', SECTION_ICONS.resources);
    content.recommendedResources.forEach((res) => {
      drawBulletPoint(
        `${res.title} (${res.type})${res.description ? ` - ${res.description}` : ''}`,
        '🔗'
      );
    });
  }
}

function renderRevertsContent(
  content: RevertsInsightContent,
  drawSectionHeader: (title: string, icon: string) => void,
  drawParagraph: (text: string, indent?: number) => void,
  drawBulletPoint: (text: string, bulletChar?: string) => void,
  drawTable: (headers: string[], rows: string[][], columnWidths?: number[]) => void,
  drawHighlightBox: (text: string) => void
) {
  // Topic Summary
  if (content.topicSummary) {
    drawSectionHeader('Topic Summary', SECTION_ICONS.summary);
    drawHighlightBox(content.topicSummary);
  }

  // Key Islamic Concepts
  if (content.keyConcepts?.length > 0) {
    drawSectionHeader('Key Islamic Concepts', SECTION_ICONS.concepts);
    content.keyConcepts.forEach((concept) => {
      let title = concept.concept;
      if (concept.arabicTerm) {
        title += ` (${concept.arabicTerm}`;
        if (concept.transliteration) title += ` - ${concept.transliteration}`;
        title += ')';
      }
      drawBulletPoint(title, '🕌');
      drawParagraph(concept.explanation, 10);
      if (concept.importance) {
        drawParagraph(`Why it matters: ${concept.importance}`, 10);
      }
    });
  }

  // Practical Applications
  if (content.practicalApplications?.length > 0) {
    drawSectionHeader('Practical Applications', SECTION_ICONS.practical);
    content.practicalApplications.forEach((app) => {
      drawBulletPoint(app.topic, '🛠️');
      drawParagraph(`How to: ${app.howTo}`, 10);
      if (app.tips) {
        drawParagraph(`💡 Tip: ${app.tips}`, 10);
      }
    });
  }

  // Questions Answered
  if (content.questionsAnswered?.length > 0) {
    drawSectionHeader('Common Questions Answered', SECTION_ICONS.questions);
    content.questionsAnswered.forEach((qa) => {
      drawBulletPoint(`Q: ${qa.question}`, '❓');
      drawParagraph(`A: ${qa.answer}`, 10);
      if (qa.additionalNotes) {
        drawParagraph(`Note: ${qa.additionalNotes}`, 10);
      }
    });
  }

  // Quran References
  if (content.quranReferences?.length > 0) {
    drawSectionHeader("Qur'an References", SECTION_ICONS.quran);
    content.quranReferences.forEach((ref) => {
      drawBulletPoint(`Surah ${ref.surah}, Ayah ${ref.ayah}`, '📖');
      if (ref.arabic) {
        drawParagraph(ref.arabic, 10);
      }
      drawParagraph(`"${ref.translation}"`, 10);
      if (ref.context) {
        drawParagraph(`Context: ${ref.context}`, 10);
      }
    });
  }

  // Hadith References
  if (content.hadithReferences?.length > 0) {
    drawSectionHeader('Hadith References', SECTION_ICONS.hadith);
    content.hadithReferences.forEach((ref) => {
      drawBulletPoint(`"${ref.text}"`, '📜');
      drawParagraph(`Source: ${ref.source}`, 10);
      if (ref.context) {
        drawParagraph(`Context: ${ref.context}`, 10);
      }
    });
  }

  // Action Items
  if (content.actionItems?.length > 0) {
    drawSectionHeader('Action Items for This Week', SECTION_ICONS.actions);
    content.actionItems.forEach((item, i) => {
      drawBulletPoint(`${item.action} (${item.frequency})`, `${i + 1}.`);
      if (item.tips) {
        drawParagraph(`Tip: ${item.tips}`, 15);
      }
    });
  }

  // Recommended Reading
  if (content.recommendedReading?.length > 0) {
    drawSectionHeader('Recommended Reading & Videos', SECTION_ICONS.reading);
    content.recommendedReading.forEach((rec) => {
      let text = rec.title;
      if (rec.author) text += ` by ${rec.author}`;
      if (rec.description) text += ` - ${rec.description}`;
      drawBulletPoint(text, '📚');
    });
  }

  // Encouragement Note
  if (content.encouragementNote) {
    drawSectionHeader('Encouragement', SECTION_ICONS.encouragement);
    drawHighlightBox(`"${content.encouragementNote}"`);
  }
}

function formatDate(dateStr: string): string {
  const date = new Date(dateStr);
  return date.toLocaleDateString('en-GB', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

export function downloadPDF(doc: jsPDF, filename: string) {
  doc.save(filename);
}

export function getPDFBlob(doc: jsPDF): Blob {
  return doc.output('blob');
}

export function getPDFDataUri(doc: jsPDF): string {
  return doc.output('datauristring');
}

// =============================================
// TALBIYAH INSIGHTS (Khutbah Study Notes) PDF
// Rendered from styled HTML via html2canvas so the PDF mirrors the on-screen
// study notes - including properly shaped Arabic - and paginates cleanly,
// placing each card whole instead of cutting it across a page break.
// =============================================

interface TalbiyahQuizMC {
  question: string;
  options: string[];
  correct_answer: string;
  explanation: string;
}

interface TalbiyahInsightsData {
  title: string;
  speaker?: string;
  khutba_date?: string;
  location?: string;
  cleaned_transcript?: string;
  main_points?: Array<{ point: string; reflection: string }>;
  quranic_words_phrases?: Array<{
    arabic: string;
    transliteration: string;
    meaning: string;
    context: string;
    quran_reference?: string;
  }>;
  key_vocabulary?: Array<{ term: string; arabic?: string; definition: string }>;
  key_themes?: Array<{ theme: string; explanation: string }>;
  quran_references?: Array<{
    arabic?: string;
    translation: string;
    reference: string;
    reflection: string;
  }>;
  hadith_references?: Array<{
    arabic?: string;
    translation: string;
    reference: string;
    reflection: string;
  }>;
  action_items?: Array<{ action: string; how_to: string }>;
  memory_aids?: Array<{ concept: string; memory_tip: string }>;
  quiz?: {
    multiple_choice?: TalbiyahQuizMC[];
    short_answer?: Array<{ question: string; suggested_answer: string }>;
    reflection?: string[];
  };
  homework?: Array<{ task: string; description: string; duration: string }>;
  summary_for_children?: string;
  summary_for_teens?: string;
  family_discussion_guide?: string[];
}

// Palette mirrors the on-screen study-note cards
interface TPalette { bg: string; border: string; text: string; bar: string; }
const T_PALETTE: Record<string, TPalette> = {
  emerald: { bg: '#ecfdf5', border: '#a7f3d0', text: '#047857', bar: '#059669' },
  amber:   { bg: '#fffbeb', border: '#fde68a', text: '#b45309', bar: '#d97706' },
  blue:    { bg: '#eff6ff', border: '#bfdbfe', text: '#1d4ed8', bar: '#3b82f6' },
  violet:  { bg: '#f5f3ff', border: '#ddd6fe', text: '#6d28d9', bar: '#8b5cf6' },
  yellow:  { bg: '#fefce8', border: '#fef08a', text: '#a16207', bar: '#eab308' },
  red:     { bg: '#fef2f2', border: '#fecaca', text: '#b91c1c', bar: '#ef4444' },
  pink:    { bg: '#fdf2f8', border: '#fbcfe8', text: '#be185d', bar: '#ec4899' },
  teal:    { bg: '#f0fdfa', border: '#99f6e4', text: '#0f766e', bar: '#14b8a6' },
  orange:  { bg: '#fff7ed', border: '#fed7aa', text: '#c2410c', bar: '#f97316' },
  cyan:    { bg: '#ecfeff', border: '#a5f3fc', text: '#0e7490', bar: '#06b6d4' },
};

const T_ARABIC_STACK = "'Amiri','Scheherazade New','Traditional Arabic','Geeza Pro','Noto Naskh Arabic',serif";
const T_BODY_STACK = "'Inter',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

function tEsc(text: unknown): string {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

// Tidy the (already AI-cleaned) transcript so it reads professionally: collapse
// runaway whitespace/blank lines, strip stray list bullets, drop empty paragraphs.
function tCleanTranscript(raw: string): string[] {
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .split('\n\n')
    .map((p) => p.replace(/^\s*[-*•]\s*/, '').trim())
    .filter((p) => p.length > 0);
}

// Build the ordered list of HTML "blocks" (each a card, or a title bar grouped
// with its first card) that make up the study-notes PDF. Exported so the layout
// can be rendered and visually checked on its own.
export function buildTalbiyahInsightsBlocks(data: TalbiyahInsightsData): string[] {
  const bar = (title: string, p: TPalette) =>
    `<div style="background:${p.bar};color:#ffffff;font-weight:700;font-size:15px;letter-spacing:.3px;padding:10px 16px;border-radius:8px;margin:0 0 14px 0;">${tEsc(title)}</div>`;

  const card = (p: TPalette, inner: string) =>
    `<div style="background:${p.bg};border:1px solid ${p.border};border-radius:12px;padding:16px 18px;">${inner}</div>`;

  const arabic = (text: string, size = 26) =>
    `<div dir="rtl" style="font-family:${T_ARABIC_STACK};font-size:${size}px;line-height:2;color:#0f172a;text-align:right;margin:0 0 10px 0;">${tEsc(text)}</div>`;

  const blocks: string[] = [];

  // Group a section so its title bar always sits with its first card; remaining
  // cards become their own blocks (each kept whole across page breaks).
  const pushSection = (title: string, p: TPalette, items: string[]) => {
    if (!items.length) return;
    blocks.push(bar(title, p) + items[0]);
    for (let i = 1; i < items.length; i++) blocks.push(items[i]);
  };

  // --- Header ---
  const fmtDate = data.khutba_date
    ? new Date(data.khutba_date).toLocaleDateString('en-US', {
        weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
      })
    : '';
  const metaBits = [
    data.speaker ? `By ${tEsc(data.speaker)}` : '',
    data.location ? tEsc(data.location) : '',
    fmtDate ? tEsc(fmtDate) : '',
  ].filter(Boolean).join('&nbsp;&nbsp;&middot;&nbsp;&nbsp;');
  blocks.push(`
    <div style="background:linear-gradient(135deg,#059669 0%,#3b82f6 100%);color:#ffffff;border-radius:14px;padding:22px 24px;margin:0 0 6px 0;">
      <div style="font-size:11px;text-transform:uppercase;letter-spacing:1.5px;opacity:.9;margin-bottom:8px;">Talbiyah Insights &middot; Khutbah Study Notes</div>
      <div style="font-size:24px;font-weight:700;line-height:1.3;">${tEsc(data.title || 'Khutbah Study Notes')}</div>
      ${metaBits ? `<div style="font-size:13px;opacity:.92;margin-top:10px;">${metaBits}</div>` : ''}
    </div>`);

  // --- Full Khutbah (cleaned transcript), professionally typeset ---
  if (data.cleaned_transcript && data.cleaned_transcript.trim()) {
    const paras = tCleanTranscript(data.cleaned_transcript);
    if (paras.length) {
      const para = (t: string) =>
        `<p style="margin:0 0 11px 0;font-size:13.5px;line-height:1.75;color:#1f2937;text-align:justify;">${tEsc(t)}</p>`;
      blocks.push(bar('Full Khutbah', T_PALETTE.emerald) + para(paras[0]));
      for (let i = 1; i < paras.length; i++) blocks.push(para(paras[i]));
    }
  }

  // --- Main Points ---
  if (data.main_points?.length) {
    const items = data.main_points.map((p, i) => card(T_PALETTE.amber, `
      <div style="display:flex;align-items:flex-start;gap:10px;">
        <div style="flex:0 0 26px;width:26px;height:26px;border-radius:50%;background:${T_PALETTE.amber.bar};color:#fff;font-size:13px;font-weight:700;text-align:center;line-height:26px;">${i + 1}</div>
        <div>
          <div style="color:${T_PALETTE.amber.text};font-weight:700;font-size:14px;margin-bottom:5px;">${tEsc(p.point)}</div>
          <div style="color:#4b5563;font-size:13px;line-height:1.6;">${tEsc(p.reflection)}</div>
        </div>
      </div>`));
    pushSection('Main Points to Reflect Upon', T_PALETTE.amber, items);
  }

  // --- Key Quranic Words & Phrases ---
  if (data.quranic_words_phrases?.length) {
    const items = data.quranic_words_phrases.map((w) => card(T_PALETTE.emerald, `
      ${w.arabic ? arabic(w.arabic, 28) : ''}
      <div style="color:${T_PALETTE.emerald.text};font-weight:700;font-size:14px;margin-bottom:6px;">${tEsc(w.transliteration)}</div>
      <div style="color:#1f2937;font-size:13px;margin-bottom:5px;"><span style="color:#6b7280;">Meaning:</span> ${tEsc(w.meaning)}</div>
      <div style="color:#4b5563;font-size:12.5px;${w.quran_reference ? 'margin-bottom:5px;' : ''}"><span style="color:#6b7280;">Context:</span> ${tEsc(w.context)}</div>
      ${w.quran_reference ? `<div style="color:${T_PALETTE.emerald.text};font-size:12.5px;font-weight:600;">${tEsc(w.quran_reference)}</div>` : ''}`));
    pushSection('Key Quranic Words & Phrases', T_PALETTE.emerald, items);
  }

  // --- Arabic Vocabulary ---
  if (data.key_vocabulary?.length) {
    const items = data.key_vocabulary.map((v) => card(T_PALETTE.violet, `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:6px;">
        <span style="color:${T_PALETTE.violet.text};font-weight:700;font-size:14px;">${tEsc(v.term)}</span>
        ${v.arabic ? `<span dir="rtl" style="font-family:${T_ARABIC_STACK};font-size:20px;color:#0f172a;">${tEsc(v.arabic)}</span>` : ''}
      </div>
      <div style="color:#4b5563;font-size:13px;line-height:1.6;">${tEsc(v.definition)}</div>`));
    pushSection('Arabic Vocabulary', T_PALETTE.violet, items);
  }

  // --- Key Themes ---
  if (data.key_themes?.length) {
    const rows = data.key_themes.map((t) => `
      <div style="padding:8px 0;border-top:1px solid ${T_PALETTE.yellow.border};">
        <div style="color:${T_PALETTE.yellow.text};font-weight:700;font-size:13.5px;margin-bottom:3px;">${tEsc(t.theme)}</div>
        <div style="color:#4b5563;font-size:13px;line-height:1.6;">${tEsc(t.explanation)}</div>
      </div>`).join('');
    blocks.push(bar('Key Themes', T_PALETTE.yellow) + card(T_PALETTE.yellow, `<div style="margin-top:-8px;">${rows}</div>`));
  }

  // --- Quran to Reflect Upon ---
  if (data.quran_references?.length) {
    const items = data.quran_references.map((r) => card(T_PALETTE.emerald, `
      ${r.arabic ? arabic(r.arabic, 26) : ''}
      <div style="color:#1f2937;font-size:14px;font-style:italic;line-height:1.7;margin-bottom:8px;">&ldquo;${tEsc(r.translation)}&rdquo;</div>
      <div style="color:${T_PALETTE.emerald.text};font-weight:700;font-size:12.5px;margin-bottom:8px;">${tEsc(r.reference)}</div>
      <div style="background:#d1fae5;border-radius:8px;padding:10px 12px;"><span style="color:${T_PALETTE.emerald.text};font-weight:600;font-size:12.5px;">Reflection:</span> <span style="color:#4b5563;font-size:12.5px;">${tEsc(r.reflection)}</span></div>`));
    pushSection('Quran to Reflect Upon', T_PALETTE.emerald, items);
  }

  // --- Hadith to Reflect Upon ---
  if (data.hadith_references?.length) {
    const items = data.hadith_references.map((r) => card(T_PALETTE.amber, `
      ${r.arabic ? arabic(r.arabic, 26) : ''}
      <div style="color:#1f2937;font-size:14px;font-style:italic;line-height:1.7;margin-bottom:8px;">&ldquo;${tEsc(r.translation)}&rdquo;</div>
      <div style="color:${T_PALETTE.amber.text};font-weight:700;font-size:12.5px;margin-bottom:8px;">${tEsc(r.reference)}</div>
      <div style="background:#fef3c7;border-radius:8px;padding:10px 12px;"><span style="color:${T_PALETTE.amber.text};font-weight:600;font-size:12.5px;">Reflection:</span> <span style="color:#4b5563;font-size:12.5px;">${tEsc(r.reflection)}</span></div>`));
    pushSection('Hadith to Reflect Upon', T_PALETTE.amber, items);
  }

  // --- Action Items ---
  if (data.action_items?.length) {
    const items = data.action_items.map((a, i) => card(T_PALETTE.red, `
      <div style="color:${T_PALETTE.red.text};font-weight:700;font-size:14px;margin-bottom:5px;">${i + 1}. ${tEsc(a.action)}</div>
      <div style="color:#4b5563;font-size:13px;line-height:1.6;"><span style="color:#6b7280;">How:</span> ${tEsc(a.how_to)}</div>`));
    pushSection('Action Items', T_PALETTE.red, items);
  }

  // --- Memory Aids ---
  if (data.memory_aids?.length) {
    const items = data.memory_aids.map((m) => card(T_PALETTE.pink, `
      <div style="color:${T_PALETTE.pink.text};font-weight:700;font-size:13.5px;margin-bottom:4px;">${tEsc(m.concept)}</div>
      <div style="color:#4b5563;font-size:13px;line-height:1.6;">${tEsc(m.memory_tip)}</div>`));
    pushSection('Memory Aids', T_PALETTE.pink, items);
  }

  // --- Quiz ---
  if (data.quiz) {
    const q = data.quiz;
    if (q.multiple_choice?.length) {
      const items = q.multiple_choice.map((m, i) => {
        const opts = (m.options || [])
          .map((o) => `<div style="padding:4px 0;color:#374151;font-size:13px;">${tEsc(o)}</div>`).join('');
        return card(T_PALETTE.blue, `
          <div style="color:#1f2937;font-weight:700;font-size:13.5px;margin-bottom:8px;">${i + 1}. ${tEsc(m.question)}</div>
          <div style="margin:0 0 8px 6px;">${opts}</div>
          <div style="background:#dbeafe;border-radius:8px;padding:9px 12px;"><span style="color:${T_PALETTE.blue.text};font-weight:700;font-size:12.5px;">Answer: ${tEsc(m.correct_answer)}</span>${m.explanation ? `<span style="color:#4b5563;font-size:12.5px;"> &mdash; ${tEsc(m.explanation)}</span>` : ''}</div>`);
      });
      pushSection('Quiz · Multiple Choice', T_PALETTE.blue, items);
    }
    if (q.short_answer?.length) {
      const items = q.short_answer.map((s, i) => card(T_PALETTE.violet, `
        <div style="color:#1f2937;font-weight:700;font-size:13.5px;margin-bottom:6px;">${i + 1}. ${tEsc(s.question)}</div>
        <div style="background:#ede9fe;border-radius:8px;padding:9px 12px;"><span style="color:${T_PALETTE.violet.text};font-weight:600;font-size:12.5px;">Suggested answer:</span> <span style="color:#4b5563;font-size:12.5px;">${tEsc(s.suggested_answer)}</span></div>`));
      pushSection('Quiz · Short Answer', T_PALETTE.violet, items);
    }
    if (q.reflection?.length) {
      const rows = q.reflection.map((r, i) =>
        `<div style="padding:6px 0;color:#374151;font-size:13px;line-height:1.6;"><span style="color:${T_PALETTE.teal.text};font-weight:700;margin-right:6px;">${i + 1}.</span>${tEsc(r)}</div>`).join('');
      blocks.push(bar('Deep Reflection Questions', T_PALETTE.teal) + card(T_PALETTE.teal, rows));
    }
  }

  // --- Homework ---
  if (data.homework?.length) {
    const items = data.homework.map((h, i) => card(T_PALETTE.orange, `
      <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:10px;margin-bottom:5px;">
        <div style="color:${T_PALETTE.orange.text};font-weight:700;font-size:13.5px;">${i + 1}. ${tEsc(h.task)}</div>
        ${h.duration ? `<div style="flex:0 0 auto;background:#ffedd5;color:${T_PALETTE.orange.text};font-size:11px;font-weight:600;padding:3px 9px;border-radius:999px;white-space:nowrap;">${tEsc(h.duration)}</div>` : ''}
      </div>
      <div style="color:#4b5563;font-size:13px;line-height:1.6;">${tEsc(h.description)}</div>`));
    pushSection('Homework Assignments', T_PALETTE.orange, items);
  }

  // --- Age-Appropriate Summaries ---
  const kids = (data.summary_for_children || '').trim();
  const teens = (data.summary_for_teens || '').trim();
  if (kids || teens) {
    let inner = '';
    if (kids) inner += card(T_PALETTE.emerald, `<div style="color:${T_PALETTE.emerald.text};font-weight:700;font-size:13.5px;margin-bottom:5px;">For Children (5-10)</div><div style="color:#374151;font-size:13px;line-height:1.6;">${tEsc(kids)}</div>`);
    if (kids && teens) inner += `<div style="height:10px;"></div>`;
    if (teens) inner += card(T_PALETTE.violet, `<div style="color:${T_PALETTE.violet.text};font-weight:700;font-size:13.5px;margin-bottom:5px;">For Teens (11-17)</div><div style="color:#374151;font-size:13px;line-height:1.6;">${tEsc(teens)}</div>`);
    blocks.push(bar('Age-Appropriate Summaries', T_PALETTE.cyan) + inner);
  }

  // --- Family Hour Discussion Guide ---
  if (data.family_discussion_guide?.length) {
    const rows = data.family_discussion_guide.map((it, i) => `
      <div style="display:flex;align-items:flex-start;gap:10px;padding:6px 0;">
        <div style="flex:0 0 24px;width:24px;height:24px;border-radius:50%;background:${T_PALETTE.teal.bar};color:#fff;font-size:12px;font-weight:700;text-align:center;line-height:24px;">${i + 1}</div>
        <div style="color:#374151;font-size:13px;line-height:1.6;padding-top:2px;">${tEsc(it)}</div>
      </div>`).join('');
    blocks.push(bar('Family Hour Discussion Guide', T_PALETTE.teal) + card(T_PALETTE.teal, rows));
  }

  return blocks;
}

export async function generateTalbiyahInsightsPDF(data: TalbiyahInsightsData): Promise<void> {
  const CONTENT_PX = 760;
  const blocks = buildTalbiyahInsightsBlocks(data);

  // --- Render the blocks off-screen and compose the paginated PDF ---
  const host = document.createElement('div');
  host.style.cssText = `position:fixed;left:-10000px;top:0;width:${CONTENT_PX}px;background:#ffffff;z-index:-1;font-family:${T_BODY_STACK};color:#1e293b;`;
  host.innerHTML = blocks
    .map((b) => `<div class="t-pdf-block" style="width:${CONTENT_PX}px;background:#ffffff;box-sizing:border-box;padding:0;">${b}</div>`)
    .join('');
  document.body.appendChild(host);

  try {
    try { await (document as unknown as { fonts?: { ready?: Promise<unknown> } }).fonts?.ready; } catch { /* fonts API unavailable */ }

    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const pageW = doc.internal.pageSize.getWidth();
    const pageH = doc.internal.pageSize.getHeight();
    const marginX = 12;
    const marginTop = 12;
    const marginBottom = 16;
    const contentW = pageW - marginX * 2;
    const usableH = pageH - marginTop - marginBottom;
    const gap = 4;
    let y = marginTop;

    const els = Array.from(host.querySelectorAll<HTMLElement>('.t-pdf-block'));
    for (const el of els) {
      const canvas = await html2canvas(el, { scale: 2, backgroundColor: '#ffffff', logging: false, useCORS: true });
      if (!canvas.width || !canvas.height) continue;
      const hmm = (canvas.height * contentW) / canvas.width;

      if (hmm <= usableH) {
        if (y + hmm > pageH - marginBottom) { doc.addPage(); y = marginTop; }
        doc.addImage(canvas, 'PNG', marginX, y, contentW, hmm, undefined, 'FAST');
        y += hmm + gap;
      } else {
        // Block taller than one page: slice it vertically across pages.
        const pxPerMm = canvas.width / contentW;
        const slicePx = Math.max(1, Math.floor(usableH * pxPerMm));
        let sy = 0;
        if (y > marginTop) { doc.addPage(); y = marginTop; }
        while (sy < canvas.height) {
          const sh = Math.min(slicePx, canvas.height - sy);
          const slice = document.createElement('canvas');
          slice.width = canvas.width;
          slice.height = sh;
          const ctx = slice.getContext('2d');
          if (ctx) {
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, slice.width, slice.height);
            ctx.drawImage(canvas, 0, sy, canvas.width, sh, 0, 0, canvas.width, sh);
          }
          const shmm = sh / pxPerMm;
          if (y + shmm > pageH - marginBottom + 0.5) { doc.addPage(); y = marginTop; }
          doc.addImage(slice, 'PNG', marginX, y, contentW, shmm, undefined, 'FAST');
          y += shmm;
          sy += sh;
          if (sy < canvas.height) { doc.addPage(); y = marginTop; }
        }
        y += gap;
      }
    }

    // Footer on every page
    const pages = doc.getNumberOfPages();
    for (let i = 1; i <= pages; i++) {
      doc.setPage(i);
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.3);
      doc.line(marginX, pageH - 12, pageW - marginX, pageH - 12);
      doc.setFontSize(8);
      doc.setTextColor(100, 116, 139);
      doc.setFont('helvetica', 'normal');
      doc.text('Generated by Talbiyah Insights  |  Always consult qualified scholars for religious rulings', pageW / 2, pageH - 7, { align: 'center' });
      doc.text(`Page ${i} of ${pages}`, pageW - marginX, pageH - 7, { align: 'right' });
    }

    const filename = `Talbiyah-Insights-${(data.title || 'khutbah').replace(/[^a-zA-Z0-9]/g, '-').substring(0, 50)}.pdf`;
    doc.save(filename);
  } finally {
    document.body.removeChild(host);
  }
}
