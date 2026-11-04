use pulldown_cmark::{Event, Options, Parser, Tag, TagEnd};
use serde::Serialize;

#[derive(Default, Serialize)]
pub struct Link {
    label: String,
    target: String,
}
#[derive(Default, Serialize)]
pub struct Cell {
    text: String,
    runs: Vec<i32>,
    links: Vec<Link>,
}
impl Cell {
    fn append(&mut self, text: &str, style: i32) {
        self.text.push_str(text);
        self.runs
            .extend([text.encode_utf16().count() as i32, style, -1]);
    }
}
#[derive(Default, Serialize)]
pub struct Block {
    kind: String,
    level: usize,
    task: String,
    cell: Cell,
    rows: Vec<Vec<Cell>>,
}
fn flush(block: &mut Block, out: &mut Vec<Block>) {
    if !block.cell.text.is_empty() || !block.rows.is_empty() || block.kind == "rule" {
        out.push(std::mem::take(block));
    }
}
pub fn parse(source: &str) -> Vec<Block> {
    let mut out = Vec::new();
    let mut b = Block::default();
    let mut style = 0;
    let mut quote = 0;
    let mut lists: Vec<Option<u64>> = Vec::new();
    let mut link: Option<(String, usize)> = None;
    let mut in_table = false;
    let mut row = Vec::new();
    let options = Options::ENABLE_TABLES
        | Options::ENABLE_STRIKETHROUGH
        | Options::ENABLE_TASKLISTS
        | Options::ENABLE_WIKILINKS;
    for event in Parser::new_ext(source, options) {
        match event {
            Event::Start(Tag::Heading { level, .. }) => {
                flush(&mut b, &mut out);
                b.kind = "heading".into();
                b.level = level as usize;
            }
            Event::Start(Tag::Paragraph) => {
                if b.kind.is_empty() {
                    b.kind = if quote > 0 { "quote" } else { "paragraph" }.into();
                }
            }
            Event::Start(Tag::BlockQuote(_)) => {
                quote += 1;
            }
            Event::End(TagEnd::BlockQuote(_)) => {
                quote -= 1;
            }
            Event::Start(Tag::List(start)) => {
                lists.push(start);
            }
            Event::End(TagEnd::List(_)) => {
                lists.pop();
            }
            Event::Start(Tag::Item) => {
                flush(&mut b, &mut out);
                b.kind = "item".into();
                b.level = lists.len();
                let marker = match lists.last_mut() {
                    Some(Some(n)) => {
                        let s = format!("{}. ", n);
                        *n += 1;
                        s
                    }
                    _ => "• ".into(),
                };
                b.cell.append(&marker, 0);
            }
            Event::Start(Tag::CodeBlock(_)) => {
                flush(&mut b, &mut out);
                b.kind = "code".into();
                style = 4;
            }
            Event::Start(Tag::Strong) => style |= 1,
            Event::End(TagEnd::Strong) => style &= !1,
            Event::Start(Tag::Strikethrough) => style |= 16,
            Event::End(TagEnd::Strikethrough) => style &= !16,
            Event::Start(Tag::Emphasis) => style |= 2,
            Event::End(TagEnd::Emphasis) => style &= !2,
            Event::Start(Tag::Link { dest_url, .. })
            | Event::Start(Tag::Image { dest_url, .. }) => {
                link = Some((dest_url.to_string(), b.cell.text.len()));
                style |= 8;
            }
            Event::End(TagEnd::Link) | Event::End(TagEnd::Image) => {
                if let Some((target, start)) = link.take() {
                    b.cell.links.push(Link {
                        label: b.cell.text[start..].to_owned(),
                        target,
                    });
                }
                style &= !8;
            }
            Event::Start(Tag::Table(_)) => {
                flush(&mut b, &mut out);
                b.kind = "table".into();
                in_table = true;
            }
            Event::End(TagEnd::TableCell) => row.push(std::mem::take(&mut b.cell)),
            Event::End(TagEnd::TableHead) | Event::End(TagEnd::TableRow) => {
                b.rows.push(std::mem::take(&mut row))
            }
            Event::End(TagEnd::Table) => {
                in_table = false;
                flush(&mut b, &mut out);
            }
            Event::End(TagEnd::Paragraph)
            | Event::End(TagEnd::Heading(_))
            | Event::End(TagEnd::CodeBlock)
            | Event::End(TagEnd::Item) => {
                if !in_table {
                    flush(&mut b, &mut out);
                    style = 0;
                }
            }
            Event::Text(text) => b.cell.append(&text, style),
            Event::Code(text) => b.cell.append(&text, style | 4),
            Event::SoftBreak => b.cell.append(" ", style),
            Event::HardBreak => b.cell.append("\n", style),
            Event::TaskListMarker(checked) => {
                b.cell = Cell::default();
                b.task = if checked { "checked" } else { "unchecked" }.into();
            }
            Event::Rule => {
                flush(&mut b, &mut out);
                b.kind = "rule".into();
                flush(&mut b, &mut out);
            }
            _ => {}
        }
    }
    flush(&mut b, &mut out);
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn commonmark_tables_links_and_code() {
        let blocks = parse("Title\n=====\n\n**Bold** and [[Folder/Note|Alias]]\n\n| A | B |\n|---|---|\n| 1 | 2 |\n\n```\n[[literal]]\n```\n\n- [x] Done");
        assert_eq!(blocks[0].kind, "heading");
        assert_eq!(blocks[1].cell.links[0].label, "Alias");
        assert_eq!(blocks[1].cell.links[0].target, "Folder/Note");
        assert_eq!(blocks[2].rows.len(), 2);
        assert_eq!(blocks[3].kind, "code");
        assert!(blocks[3].cell.links.is_empty());
        assert_eq!(blocks[4].task, "checked");
    }
}
