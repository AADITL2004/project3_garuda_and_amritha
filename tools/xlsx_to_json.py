"""Turn the story spreadsheet into the JSON file the website loads.

    python tools/xlsx_to_json.py story.xlsx data/story.json

story.xlsx has three sheets, each with a header row:
  Lines        Page | Screen title | Line | Story text | Scene description
  Story Pages  Page | Title | Paragraph | Text
  Characters   ID | Name | About | Image | Alt text
Every text column can have a Hindi and a Marathi column beside it, named like "Story text (Hindi)" and
"Story text (Marathi)". They come out as text_hi / text_mr (title_hi, name_mr, ...) next to the English;
an empty cell is left out, and the site shows the English there instead.
The result groups the rows by page, in line order, so each page can find its own words.
"""
import json, sys
from openpyxl import load_workbook

def rows(ws):
    it = ws.iter_rows(values_only=True)
    head = [str(h).strip() for h in next(it)]
    for r in it:
        if any(v not in (None, '') for v in r):
            yield {h: ('' if v is None else v) for h, v in zip(head, r)}

def text(v):
    return ' '.join(str(v).split())      # tidy stray spaces and line breaks from editing in Excel

LANGS = {'hi': 'Hindi', 'mr': 'Marathi'}

def tr(r, column, key):
    """the Hindi and Marathi versions of one column, as {key_hi: ..., key_mr: ...}, skipping empty cells"""
    out = {}
    for code, name in LANGS.items():
        v = text(r.get(f'{column} ({name})', ''))
        if v: out[f'{key}_{code}'] = v
    return out

def main(src, dst):
    wb = load_workbook(src, read_only=True, data_only=True)
    data = {'title': 'Garuda and Amrita', 'pages': {}, 'characters': []}
    for r in sorted(rows(wb['Lines']), key=lambda r: int(r['Line'])):
        page = data['pages'].setdefault(r['Page'], {'title': text(r['Screen title']), **tr(r, 'Screen title', 'title'),
                                                    'kind': 'scene', 'lines': []})
        page['lines'].append({'text': text(r['Story text']), **tr(r, 'Story text', 'text'), 'scene': text(r['Scene description'])})
    for r in sorted(rows(wb['Story Pages']), key=lambda r: int(r['Paragraph'])):
        page = data['pages'].setdefault(r['Page'], {'title': text(r['Title']), **tr(r, 'Title', 'title'),
                                                    'kind': 'story', 'lines': []})
        page['lines'].append({'text': text(r['Text']), **tr(r, 'Text', 'text')})
    for r in rows(wb['Characters']):
        data['characters'].append({'id': r['ID'], 'name': text(r['Name']), **tr(r, 'Name', 'name'),
                                   'about': text(r['About']), **tr(r, 'About', 'about'),
                                   'image': text(r['Image']), 'alt': text(r['Alt text'])})
    with open(dst, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
    n = sum(len(p['lines']) for p in data['pages'].values())
    print(f'{dst}: {len(data["pages"])} pages, {n} lines, {len(data["characters"])} characters')

if __name__ == '__main__':
    if len(sys.argv) != 3: sys.exit(__doc__)
    main(sys.argv[1], sys.argv[2])
