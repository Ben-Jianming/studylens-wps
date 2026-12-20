"""Generate ephemeral Office format inputs for the local parser test only."""
from pathlib import Path
import sys
from pptx import Presentation
from pptx.util import Inches,Pt
from docx import Document
source=[
    ("Database systems","A foreign key references the primary key of another table."),
    ("Computer systems","A process may enter the critical section only if it holds the lock."),
    ("Java programming","Method overloading allows different parameter lists."),
    ("Probability and statistics","Calculate the sample mean and the standard deviation.")
]
target=Path(sys.argv[1])
target.mkdir(parents=True,exist_ok=True)
presentation=Presentation()
doc=Document()
for n,(title,message) in enumerate(source):
    slide=presentation.slides.add_slide(presentation.slide_layouts[6])
    for (size,top,string) in [(32,0.9,title),(21,2.1,message)]:
        run=slide.shapes.add_textbox(Inches(0.7),Inches(top),Inches(8.5),Inches(2)).text_frame
        run.word_wrap=True
        run.text=string
        run.paragraphs[0].font.size=Pt(size)
    if n:doc.add_page_break()
    doc.add_heading(title,level=1)
    doc.add_paragraph(message)
presentation.save(target/'Slides.pptx')
doc.save(target/'Workbook.docx')
