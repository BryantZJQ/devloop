import sys
import tkinter
from tkinter import filedialog

if __name__ == "__main__":
    root = tkinter.Tk()
    root.withdraw()
    root.attributes("-topmost", True)
    directory = filedialog.askdirectory(parent=root, mustexist=True, title="选择 Git 仓库根目录")
    root.destroy()
    sys.stdout.buffer.write(directory.encode("utf-8"))
