"""Generate original, low-resolution art and bitmap-style display font."""
from pathlib import Path
from PIL import Image, ImageDraw
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
import random

OUT = Path(__file__).resolve().parents[1] / "docs/assets"
OUT.mkdir(exist_ok=True, parents=True)

# Hand-authored 5 x 7 arcade lettering. Each digit and suit is its own glyph.
patterns = {
"A":"01110/10001/10001/11111/10001/10001/10001",
"B":"11110/10001/10001/11110/10001/10001/11110",
"C":"01111/10000/10000/10000/10000/10000/01111",
"D":"11110/10001/10001/10001/10001/10001/11110",
"E":"11111/10000/10000/11110/10000/10000/11111",
"F":"11111/10000/10000/11110/10000/10000/10000",
"G":"01111/10000/10000/10111/10001/10001/01111",
"H":"10001/10001/10001/11111/10001/10001/10001",
"I":"111/010/010/010/010/010/111",
"J":"00111/00010/00010/00010/10010/10010/01100",
"K":"10001/10010/10100/11000/10100/10010/10001",
"L":"10000/10000/10000/10000/10000/10000/11111",
"M":"10001/11011/10101/10101/10001/10001/10001",
"N":"10001/11001/10101/10011/10001/10001/10001",
"O":"01110/10001/10001/10001/10001/10001/01110",
"P":"11110/10001/10001/11110/10000/10000/10000",
"Q":"01110/10001/10001/10001/10101/10010/01101",
"R":"11110/10001/10001/11110/10100/10010/10001",
"S":"01111/10000/10000/01110/00001/00001/11110",
"T":"11111/00100/00100/00100/00100/00100/00100",
"U":"10001/10001/10001/10001/10001/10001/01110",
"V":"10001/10001/10001/10001/10001/01010/00100",
"W":"10001/10001/10001/10101/10101/11011/10001",
"X":"10001/10001/01010/00100/01010/10001/10001",
"Y":"10001/10001/01010/00100/00100/00100/00100",
"Z":"11111/00001/00010/00100/01000/10000/11111",
"0":"01110/10001/10011/10101/11001/10001/01110",
"1":"010/110/010/010/010/010/111",
"2":"01110/10001/00001/00010/00100/01000/11111",
"3":"11110/00001/00001/01110/00001/00001/11110",
"4":"10010/10010/10010/11111/00010/00010/00010",
"5":"11111/10000/10000/11110/00001/00001/11110",
"6":"01110/10000/10000/11110/10001/10001/01110",
"7":"11111/00001/00010/00100/01000/01000/01000",
"8":"01110/10001/10001/01110/10001/10001/01110",
"9":"01110/10001/10001/01111/00001/00001/01110",
"!":"1/1/1/1/1/0/1",
"?":"01110/10001/00001/00010/00100/00000/00100",
".":"0/0/0/0/0/0/1",
":":"0/0/1/0/0/1/0",
"-":"000/000/000/111/000/000/000",
"+":"00000/00100/00100/11111/00100/00100/00000",
"=":"00000/00000/11111/00000/11111/00000/00000",
"/":"00001/00001/00010/00100/01000/10000/10000",
"♠":"0001000/0011100/0111110/1111111/1111111/0011100/0111110",
"♥":"0110110/1111111/1111111/1111111/0111110/0011100/0001000",
"♦":"0001000/0011100/0111110/1111111/0111110/0011100/0001000",
"♣":"0011100/0011100/1111111/1111111/1101011/0011100/0111110",
"—":"00000/00000/00000/11111/00000/00000/00000",
"−":"00000/00000/00000/11111/00000/00000/00000",
" ":"000/000/000/000/000/000/000",
}
glyphs={};metrics={};cmap={};order=[".notdef"]
pen=TTGlyphPen(None)
glyphs[".notdef"]=pen.glyph();metrics[".notdef"]=(600,0)
for char,p in patterns.items():
    name="uni%04X"%ord(char);order.append(name);cmap[ord(char)]=name
    if char.isalpha() and char.isascii(): cmap[ord(char.lower())]=name
    pen=TTGlyphPen(None)
    lines=p.split("/")
    for y,line in enumerate(lines):
        for x,k in enumerate(line):
            if k!="1":continue
            l=x*100+40;b=(6-y)*100
            pen.moveTo((l,b));pen.lineTo((l,b+100));pen.lineTo((l+100,b+100));pen.lineTo((l+100,b));pen.closePath()
    glyphs[name]=pen.glyph();metrics[name]=(len(lines[0])*100+100,40 if char!=" " else 0)
fb=FontBuilder(1000,isTTF=True)
fb.setupGlyphOrder(order);fb.setupCharacterMap(cmap);fb.setupGlyf(glyphs);fb.setupHorizontalMetrics(metrics)
fb.setupHorizontalHeader(ascent=790,descent=-210)
fb.setupNameTable({"familyName":"Counterstrike Grid","styleName":"Regular","uniqueFontIdentifier":"CounterstrikeGrid-04","fullName":"Counterstrike Grid","psName":"CounterstrikeGrid","version":"Version 1.0"})
fb.setupOS2(sTypoAscender=790,sTypoDescender=-210,usWinAscent=790,usWinDescent=210)
fb.setupPost();fb.font.flavor="woff";fb.save(OUT/"grid.woff")

# Night arena. All artwork is original and designed on a low-resolution grid.
w,h=384,110
im=Image.new("RGB",(w,h));d=ImageDraw.Draw(im)
sky=["#17172f","#20213e","#2d2b50","#3d315c","#5a3864","#754467","#9c536b","#c77575"]
for i,c in enumerate(sky):d.rectangle((0,i*8,w, min(64,(i+1)*8-1)),fill=c)
# Setting sun with horizontal scan breaks.
d.ellipse((160,8,224,72),fill="#f2b16e")
for y,c in [(29,"#e99a72"),(39,"#d88372"),(47,"#b76b77"),(54,"#985b76"),(60,"#794d73")]:
    d.rectangle((160,y,224,y+2),fill=c)
r=random.Random(402)
for i in range(62):
    x=r.randrange(w);y=r.randrange(1,39)
    if x<156 or x>228:d.point((x,y), fill=r.choice(["#9184ad","#6f6c99","#ce9caa"]))
# Distant skyline (two layers, varied silhouettes and windows).
for base,fill,window,sizes,heights in [(77,"#363452","#b18583",(6,13),(10,28)),(84,"#202339","#655577",(8,23),(12,38))]:
    x=-5
    while x<w:
        bw=r.randint(*sizes);bh=r.randint(*heights);top=base-bh
        d.rectangle((x,top,x+bw,base),fill=fill)
        if r.random()<.4:d.rectangle((x+2,top-3,x+bw-2,top),fill=fill)
        if r.random()<.13:d.line((x+bw//2,top-8,x+bw//2,top),fill=fill)
        for yy in range(top+4,base-2,5):
            for xx in range(x+2,x+bw-1,4):
                if r.random()<.3:d.rectangle((xx,yy,xx+1,yy+1),fill=window)
        x+=bw+r.randrange(1,4)
# Near rooftop rail and floor lattice.
d.rectangle((0,76,383,81),fill="#12152a")
d.line((0,76,383,76),fill="#6d587e",width=1)
for x in range(0,w,24):d.rectangle((x,77,x+2,87),fill="#17192a")
d.rectangle((0,85,w,109),fill="#29243b")
d.line((0,86,w,86),fill="#b05b82",width=1)
for y in [93,101,109]:d.line((0,y,w,y),fill="#4c3c60",width=1)
for x in range(-100,w+100,30):d.line((192+(x-192)*.65,87,x,110),fill="#4c3c60",width=1)
im.save(OUT/"arena.png",optimize=True)

# Fighter miniatures: asymmetrical poses, flat colour blocks and 1px dark outlines.
def fighter(rival=False):
    im=Image.new("RGBA",(52,65));d=ImageDraw.Draw(im)
    outline="#111328"; darkest="#28253e"
    main,shadow,lit,accent,skin,light,shade = (
        ("#d36b6d","#8d3e59","#f5a079","#ffe39c","#b47e6c","#edb693","#805367") if rival else
        ("#35a5ad","#235a76","#7fddd2","#f4d387","#a26d54","#dca57c","#734f52")
    )
    def poly(points, fill, edge=outline):d.polygon(points,fill=fill,outline=edge)
    def rect(bounds, fill):d.rectangle(bounds,fill=fill)
    d.ellipse((4,60,49,64),fill="#111328a0")
    # Rear foot, extended rear leg and front trouser leg.
    poly([(16,36),(28,38),(25,48),(14,60),(4,61),(4,57),(13,46)],shadow)
    poly([(24,39),(35,36),(38,48),(32,54),(35,60),(44,60),(45,63),(29,63),(25,58),(28,49)],main)
    poly([(15,47),(21,49),(13,58),(8,58)],main,None)
    poly([(34,44),(35,48),(31,53),(30,60),(27,57),(28,50)],lit,None)
    poly([(5,57),(12,57),(14,60),(12,63),(2,63),(2,60)],darkest);rect((4,60,9,60),lit)
    poly([(29,60),(34,59),(38,60),(45,60),(47,63),(28,63)],darkest);rect((37,61,43,61),lit)
    # Jacket and belt.
    poly([(17,16),(29,15),(35,24),(35,34),(32,40),(23,42),(15,38),(10,27)],main)
    poly([(12,25),(18,25),(22,33),(21,39),(15,37)],shadow,None)
    poly([(21,18),(27,17),(31,22),(25,31),(22,25)],lit,None)
    poly([(23,25),(26,24),(25,34),(21,36)],accent,None)
    poly([(14,36),(23,37),(33,34),(33,39),(25,42),(15,40)],darkest)
    rect((23,37,27,39),accent);rect((24,38,26,38),outline)
    # Back arm bent in guard: arm from shoulder, fist near cheek.
    poly([(14,19),(20,21),(20,28),(12,33),(6,29),(5,22),(9,16),(14,18),(12,23),(13,25)],shadow)
    poly([(7,19),(8,15),(12,14),(15,17),(14,21),(11,22)],darkest)
    rect((9,16,13,17),lit)
    # Forward arm, forearm lifted.
    poly([(28,21),(34,20),(39,25),(43,21),(47,23),(45,30),(39,34),(34,32),(30,29)],main)
    poly([(34,24),(39,28),(42,25),(44,25),(42,30),(38,31),(34,28)],lit,None)
    poly([(42,20),(43,17),(48,17),(50,20),(49,24),(45,26),(41,23)],darkest)
    rect((44,18,48,19),lit);rect((45,22,49,23),accent)
    # Neck, head and strong swept haircut / rival visor.
    poly([(22,13),(29,12),(30,18),(26,22),(21,18)],shade)
    poly([(19,4),(30,4),(34,8),(34,13),(37,15),(35,16),(33,20),(25,20),(20,15),(17,11)],skin)
    poly([(27,6),(31,7),(33,10),(33,14),(35,15),(31,16),(31,18),(27,18),(24,13)],light,None)
    rect((29,11,32,12),outline);rect((32,12,33,12),light)
    if rival:
        poly([(16,4),(19,1),(30,1),(35,5),(35,11),(28,11),(23,9),(19,12),(16,10)],darkest)
        poly([(21,5),(32,5),(35,7),(35,9),(24,9)],lit,None)
        rect((30,9,34,10),accent);rect((19,2,27,3),shadow)
        poly([(15,20),(21,19),(22,24),(15,27),(10,23)],shadow)
        rect((13,21,18,22),lit)
        rect((26,16,33,17),darkest)
    else:
        poly([(16,5),(18,1),(23,1),(24,0),(30,2),(34,4),(34,8),(28,7),(24,9),(19,12),(16,10)],darkest)
        rect((19,3,25,4),"#49405b")
        poly([(16,8),(20,8),(32,7),(35,8),(35,11),(22,11),(18,12),(15,11)],accent)
        poly([(16,9),(12,9),(7,5),(4,6),(9,11),(15,13)],accent)
        poly([(14,12),(9,13),(5,11),(5,13),(11,16),(17,14)],lit)
        rect((30,11,33,12),outline)
        poly([(25,18),(31,17),(30,19),(25,20)],shade,None)
    return im.transpose(Image.Transpose.FLIP_LEFT_RIGHT) if rival else im

fighter().save(OUT/"player.png",optimize=True)
fighter(True).save(OUT/"rival.png",optimize=True)
