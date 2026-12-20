"""Regenerate the four original tutorial pages with ReportLab."""
from reportlab.pdfgen.canvas import Canvas
from reportlab.lib.colors import HexColor as col
import math
from pathlib import Path
W,H=1080,735
c=Canvas(str(Path(__file__).with_name('Tutorial.pdf')),pagesize=(W,H),invariant=1)
c.setTitle("StudyLens • Reading lab")
ink="#142E31";muted="#526766";teal="#007263";green="#DFF3EB";slate="#214540";paper="#FFFEFA"; rule="#D7E1DC"; orange="#A14626";peach="#FBE9DC"
def rect(x,y,w,h,fill,r=0,stroke=None,lw=1):
    c.setFillColor(col(fill));c.setLineWidth(lw)
    if stroke: c.setStrokeColor(col(stroke))
    c.roundRect(x,H-y-h,w,h,r,stroke=int(bool(stroke)),fill=1)
def txt(x,y,t,font="Helvetica",s=27,clr=ink):
    c.setFillColor(col(clr));c.setFont(font,s);c.drawString(x,H-y,t)
def label(x,y,t,clr=teal,s=17): txt(x,y,t,"Helvetica-Bold",s,clr)
def line(x,y,x2,y2,clr=rule,w=1):
    c.setStrokeColor(col(clr));c.setLineWidth(w);c.line(x,H-y,x2,H-y2)
def arrow(x,y,x2,y2,clr=teal):
    line(x,y,x2,y2,clr,2.5)
    for a in [-.52,.52]:
        t=math.atan2(y-y2,x-x2)+a
        line(x2,y2,x2+math.cos(t)*12,y2+math.sin(t)*12,clr,2.5)
def heading(num,course,title):
    rect(0,0,W,H,paper)
    rect(65,61,31,5,teal,2)
    label(110,70,course)
    txt(941,70,f'0{num} / 04','Courier-Bold',18,muted)
    txt(63,159,title,'Times-Bold',62)
    line(66,194,1014,194)
    line(66,656,1014,656)
    txt(66,695,'StudyLens    /    Reading lab','Helvetica',17,muted)
    txt(876,695,'EXAMPLE   0'+str(num),'Helvetica-Bold',16,muted)
def table(x,title,cols,rows,selected):
    label(x,379,title,ink,19)
    rect(x,400,407,191,'#FFFFFF',12,rule,1.4)
    rect(x+1,401,201,189,green if selected=='PK' else peach,11)
    rect(x+189,401,13,189,green if selected=='PK' else peach)
    txt(x+21,439,cols[0],"Helvetica-Bold",21,slate if selected=='PK' else orange)
    rect(x+145,416,41,29,"#FFFFFF",6);label(x+154,436,selected,teal if selected=='PK' else orange,15)
    txt(x+223,439,cols[1],"Helvetica-Bold",21,ink)
    for i,(a,b) in enumerate(rows):
        line(x+1,463+63*i,x+406,463+63*i,rule)
        txt(x+22,503+63*i,a,'Courier',23);txt(x+223,503+63*i,b,'Helvetica',23)
    line(x+202,400,x+202,591,rule)
heading(1,'DATABASE SYSTEMS','Keys in a relational database')
txt(66,255,'A primary key uniquely identifies each row in a table.')
txt(66,307,'A foreign key references the primary key of another table.')
table(66,'Enrolments',["StudentID","Module"],[("1042","Databases"),("1042","Statistics")],"FK")
table(606,'Students',["StudentID","Name"],[("1042","Alex"),("1058","Mina")],"PK")
arrow(485,497,593,497)
c.showPage()
heading(2,'COMPUTER SYSTEMS','Process synchronization')
txt(66,255,'A process may enter the critical section only if it holds the lock.')
txt(66,307,'Mutual exclusion protects a shared resource.')
for x,y,t,color in [(66,391,'Process A',green),(66,511,'Process B',peach),(430,451,'Lock',green),(750,451,'Critical section',green)]:
    rect(x,y,249,79,color,12)
    txt(x+(249-c.stringWidth(t,"Helvetica-Bold",25))/2,y+48,t,'Helvetica-Bold',25,ink)
line(315,430,372,430,teal,2.5);line(372,430,372,490,teal,2.5);arrow(372,490,425,490)
arrow(680,490,745,490)
line(315,550,372,550,orange,2);line(372,540,372,560,orange,2);txt(395,559,"Waiting",'Helvetica',23,orange)
c.showPage()
heading(3,'JAVA PROGRAMMING','Overloading and overriding')
txt(66,255,'Method overloading allows different parameter lists.')
txt(66,307,'A subclass can override an inherited instance method.')
for i,(title,defs) in enumerate([("Overloading",["print(int value)","print(String value)"]),("Overriding",["Animal:  speak()","Dog:     speak()"])]):
    x=66+i*487
    rect(x,375,460,214,green if not i else peach,15)
    txt(x+27,427,title,'Helvetica-Bold',26)
    for j,d in enumerate(defs):txt(x+27,492+47*j,d,'Courier',23)
c.showPage()
heading(4,'PROBABILITY & STATISTICS','The language of a question')
txt(66,253,'Which of the following statements is not necessarily true?')
txt(66,305,'Justify your answer with at least one example.')
for i,(a,b,d) in enumerate([("At least two",">= 2","2, 3, 4, ..."),("At most two","<= 2","0, 1, 2"),("Exactly two","= 2","2")]):
    x=66+325*i;rect(x,380,299,207,green if i!=1 else peach,14)
    txt(x+26,431,a,'Helvetica-Bold',23)
    txt(x+26,496,b,'Courier-Bold',41)
    txt(x+26,548,d,'Helvetica',23,muted)
c.showPage();c.save()
