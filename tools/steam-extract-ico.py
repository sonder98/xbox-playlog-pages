import sys, io
from PIL import Image

def extract(data):
    with Image.open(io.BytesIO(data)) as im:
        if im.format != 'ICO':
            raise ValueError('Not an ICO file')
        sizes = sorted((w,h) for w,h in im.ico.sizes() if w == h and w >= 256 and w <= 512)
        if not sizes:
            raise ValueError('No native high-resolution square frame')
        frame = im.ico.getimage(sizes[-1]).convert('RGBA')
        if frame.size != sizes[-1]:
            raise ValueError('Unexpected frame dimensions')
        output = io.BytesIO()
        frame.save(output, format='PNG')
        return output.getvalue()

if __name__ == '__main__':
    sys.stdout.buffer.write(extract(sys.stdin.buffer.read(1048577)))
