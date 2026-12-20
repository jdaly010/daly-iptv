import cairocffi as cairo, math, sys, numpy as np, cv2, os
OUT = sys.argv[1] if len(sys.argv) > 1 else '/home/claude/logo'
os.makedirs(OUT, exist_ok=True)
CYAN=(0/255,229/255,1.0); VIOLET=(124/255,77/255,1.0); MAGENTA=(1.0,47/255,180/255)
BG1=(7/255,10/255,20/255); BG2=(20/255,24/255,52/255)

def grad(x0,y0,x1,y1):
    g=cairo.LinearGradient(x0,y0,x1,y1)
    g.add_color_stop_rgb(0,*CYAN); g.add_color_stop_rgb(0.55,*VIOLET); g.add_color_stop_rgb(1,*MAGENTA)
    return g

def rrect(c,x,y,w,h,r):
    c.new_sub_path(); c.arc(x+w-r,y+r,r,-math.pi/2,0); c.arc(x+w-r,y+h-r,r,0,math.pi/2)
    c.arc(x+r,y+h-r,r,math.pi/2,math.pi); c.arc(x+r,y+r,r,math.pi,1.5*math.pi); c.close_path()

def d_path(c, cx, cy, size, skew=0.18):
    """Bold italic 'D' with a play-button counter."""
    h=size; w=size*0.86; t=size*0.2   # stroke
    x0=cx-w/2; y0=cy-h/2
    c.save()
    c.translate(cx,cy); c.transform(cairo.Matrix(1,0,-skew,1,0,0)); c.translate(-cx,-cy)
    r=h/2
    # outer
    c.move_to(x0,y0); c.line_to(x0+w-r,y0); c.arc(x0+w-r,cy,r,-math.pi/2,math.pi/2); c.line_to(x0,y0+h); c.close_path()
    # inner counter (reverse direction for even-odd)
    ri=r-t; xi=x0+t
    c.move_to(xi,y0+t); c.line_to(xi,y0+h-t); c.line_to(x0+w-r,y0+h-t); c.arc_negative(x0+w-r,cy,ri,math.pi/2,-math.pi/2); c.close_path()
    c.restore()
    return (x0,y0,w,h,t,r)

def play_tri(c, cx, cy, size, skew=0.18):
    s=size
    c.save(); c.translate(cx,cy); c.transform(cairo.Matrix(1,0,-skew,1,0,0)); c.translate(-cx,-cy)
    c.move_to(cx-s*0.42,cy-s*0.5); c.line_to(cx+s*0.55,cy); c.line_to(cx-s*0.42,cy+s*0.5); c.close_path()
    c.restore()

def glow_layer(w,h,draw, blur):
    surf=cairo.ImageSurface(cairo.FORMAT_ARGB32,w,h); c=cairo.Context(surf); draw(c)
    a=np.frombuffer(surf.get_data(),np.uint8).reshape(h,surf.get_stride()//4,4)[:, :w].copy()
    small=cv2.resize(a,(max(1,w//4),max(1,h//4)),interpolation=cv2.INTER_AREA)
    k=max(3,int(blur/4)|1)
    small=cv2.GaussianBlur(small,(k,k),0)
    big=cv2.resize(small,(w,h),interpolation=cv2.INTER_LINEAR)
    return big

def composite(base_surf, layer, strength=1.0):
    w,h=base_surf.get_width(),base_surf.get_height()
    b=np.frombuffer(base_surf.get_data(),np.uint8).reshape(h,base_surf.get_stride()//4,4)
    bb=b[:, :w].astype(np.float32); L=layer.astype(np.float32)*strength
    out=np.clip(bb+L,0,255).astype(np.uint8)  # additive glow
    b[:, :w]=out; base_surf.mark_dirty()

def mark(c, W, H, cx, cy, size, with_bg=True):
    pass

def draw_mark(c, cx, cy, size):
    # D with gradient + play triangle inside
    d_path(c,cx,cy,size); c.set_fill_rule(cairo.FILL_RULE_EVEN_ODD)
    c.set_source(grad(cx-size*0.5,cy-size*0.5,cx+size*0.5,cy+size*0.5)); c.fill()
    play_tri(c,cx+size*0.02,cy,size*0.34)
    c.set_source_rgb(1,1,1); c.fill()

def icon(size, bg=True, scale=0.62):
    W=H=size
    surf=cairo.ImageSurface(cairo.FORMAT_ARGB32,W,H); c=cairo.Context(surf)
    if bg:
        g=cairo.LinearGradient(0,0,W,H); g.add_color_stop_rgb(0,*BG2); g.add_color_stop_rgb(1,*BG1)
        c.set_source(g); c.paint()
        # faint grid lines for a broadcast feel
        c.set_source_rgba(1,1,1,0.035); c.set_line_width(max(1,W/400))
        for i in range(1,12):
            y=H*i/12; c.move_to(0,y); c.line_to(W,y)
        c.stroke()
    cx,cy,sz=W*0.5,H*0.5,W*scale
    gl=glow_layer(W,H,lambda cc: draw_mark(cc,cx,cy,sz), blur=W*0.12)
    composite(surf, gl, 0.9)
    c=cairo.Context(surf); draw_mark(c,cx,cy,sz)
    return surf

def text_w(c, s, size, family):
    c.select_font_face(family, cairo.FONT_SLANT_NORMAL, cairo.FONT_WEIGHT_NORMAL); c.set_font_size(size)
    return c.text_extents(s)

def wordmark(c, x, ybase, size, spacing=0.06):
    """'DALY' white + 'IPTV' gradient, Anton, letter-spaced."""
    c.select_font_face('Anton', cairo.FONT_SLANT_NORMAL, cairo.FONT_WEIGHT_NORMAL); c.set_font_size(size)
    def run(s, x, src):
        for ch in s:
            ext=c.text_extents(ch); c.move_to(x,ybase); c.text_path(ch); c.set_source(src) if not isinstance(src,tuple) else c.set_source_rgb(*src); c.fill(); x+=ext[4]+size*spacing
        return x
    x=run('DALY', x, (1,1,1)); x+=size*0.18
    gx=x; tw=sum(c.text_extents(ch)[4]+size*spacing for ch in 'IPTV')
    x=run('IPTV', x, grad(gx,ybase-size,gx+tw,ybase))
    return x

def wordmark_width(size, spacing=0.06):
    s=cairo.ImageSurface(cairo.FORMAT_ARGB32,10,10); c=cairo.Context(s)
    c.select_font_face('Anton', cairo.FONT_SLANT_NORMAL, cairo.FONT_WEIGHT_NORMAL); c.set_font_size(size)
    w=sum(c.text_extents(ch)[4]+size*spacing for ch in 'DALY')+size*0.18+sum(c.text_extents(ch)[4]+size*spacing for ch in 'IPTV')
    return w-size*spacing

def banner(W,H,name=None):
    surf=cairo.ImageSurface(cairo.FORMAT_ARGB32,W,H); c=cairo.Context(surf)
    g=cairo.LinearGradient(0,0,W,H); g.add_color_stop_rgb(0,*BG2); g.add_color_stop_rgb(1,*BG1); c.set_source(g); c.paint()
    msz=H*0.56; fs=H*0.36
    ww=wordmark_width(fs); gap=H*0.12
    total=msz*0.9+gap+ww
    if total>W*0.9:
        k=W*0.9/total; msz*=k; fs*=k; ww=wordmark_width(fs); gap*=k; total=msz*0.9+gap+ww
    x=(W-total)/2; cx=x+msz*0.45; cy=H/2
    gl=glow_layer(W,H,lambda cc: draw_mark(cc,cx,cy,msz),blur=H*0.18); composite(surf,gl,0.85)
    c=cairo.Context(surf); draw_mark(c,cx,cy,msz)
    # baseline so caps are vertically centered: Anton cap height ~0.73em
    wordmark(c, x+msz*0.9+gap, cy+fs*0.36, fs)
    return surf

def splash(size):
    surf=cairo.ImageSurface(cairo.FORMAT_ARGB32,size,size)
    cx=size/2; cy=size*0.42; msz=size*0.36
    gl=glow_layer(size,size,lambda cc: draw_mark(cc,cx,cy,msz),blur=size*0.1); composite(surf,gl,0.8)
    c=cairo.Context(surf); draw_mark(c,cx,cy,msz)
    fs=size*0.12; ww=wordmark_width(fs); wordmark(c,(size-ww)/2,size*0.82,fs)
    return surf

if __name__=='__main__':
    icon(1024).write_to_png(f'{OUT}/icon.png')
    icon(1024,bg=False,scale=0.44).write_to_png(f'{OUT}/adaptive-icon.png')
    splash(1200).write_to_png(f'{OUT}/splash.png')
    for w,h in [(400,240),(800,480),(1280,768),(1920,720),(3840,1440),(2320,720),(4640,1440)]:
        banner(w,h).write_to_png(f'{OUT}/icon-{w}x{h}.png')
    icon(760).write_to_png(f'{OUT}/icon-760x760.png')
    icon(192).write_to_png(f'{OUT}/mark-192.png')
    # transparent mark for in-app header
    s=icon(256,bg=False,scale=0.86); s.write_to_png(f'{OUT}/mark.png')
    print('ok')
