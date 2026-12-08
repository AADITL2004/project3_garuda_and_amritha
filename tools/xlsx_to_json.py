"""Turn the story spreadsheet into the JSON file the website loads.

    python tools/xlsx_to_json.py story.xlsx data/story.json

story.xlsx has three sheets, each with a header row:
  Lines        Page | Screen title | Line | Story text | Scene description
  Story Pages  Page | Title | Paragraph | Text
  Characters   ID | Name | About | Image | Alt text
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

def main(src, dst):
    wb = load_workbook(src, read_only=True, data_only=True)
    data = {'title': 'Garuda and Amrita', 'pages': {}, 'characters': []}
    for r in sorted(rows(wb['Lines']), key=lambda r: int(r['Line'])):
        page = data['pages'].setdefault(r['Page'], {'title': text(r['Screen title']), 'kind': 'scene', 'lines': []})
        page['lines'].append({'text': text(r['Story text']), 'scene': text(r['Scene description'])})
    for r in sorted(rows(wb['Story Pages']), key=lambda r: int(r['Paragraph'])):
        page = data['pages'].setdefault(r['Page'], {'title': text(r['Title']), 'kind': 'story', 'lines': []})
        page['lines'].append({'text': text(r['Text'])})
    for r in rows(wb['Characters']):
        data['characters'].append({'id': r['ID'], 'name': text(r['Name']), 'about': text(r['About']),
                                   'image': text(r['Image']), 'alt': text(r['Alt text'])})
    with open(dst, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
    n = sum(len(p['lines']) for p in data['pages'].values())
    print(f'{dst}: {len(data["pages"])} pages, {n} lines, {len(data["characters"])} characters')

if __name__ == '__main__':
    if len(sys.argv) != 3: sys.exit(__doc__)
    main(sys.argv[1], sys.argv[2])
