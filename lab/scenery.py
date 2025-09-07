import turtle as t
import random



def draw_pine(height):
    '''
    
    :precondition:
    :postcondition:
    '''
    t.left(90)
    t.forward(height)
    t.right(90)
    t.forward(height*0.3)
    t.left(120)
    t.forward(height*0.6)
    t.left(120)
    t.forward(height*0.6)
    t.left(120)
    t.forward(height*0.3)
    t.right(90)
    t.forward(height)
    t.left(90)

# draw_tree(234)
def draw_maple(h):
    '''
    
    :precondition:
    :postcondition:
    '''
    t.left(90)
    t.forward(h)
    t.right(90)
    t.circle(h*0.4)
    t.right(90)
    t.forward(h)
    t.left(90)

# t.speed(0)
# draw_maple(123)

def draw_house(w, color):
    '''
    
    :precondition:
    :postcondition:
    '''
    t.pencolor(color)
    t.left(90)
    t.forward(w)
    t.right(45)
    t.forward(w/(2**(1/2)))
    t.right(90)
    t.forward(w/(2**(1/2)))
    t.right(45)
    t.forward(w)
    t.left(90)
    t.backward(w)
    t.forward(w)
    t.pencolor('black')

tree1_height=random.randint(50,200)
tree2_height=random.randint(50,200)


def generate_tree1():    
    '''
    
    :precondition:
    :postcondition:
    '''
    trees1 = [draw_pine, draw_maple]
    tree2 = random.choice(trees1)
    tree2(tree1_height)
    
def generate_tree2():  
    '''
    
    :precondition:
    :postcondition:
    '''  
    trees1 = [draw_pine, draw_maple]
    tree2 = random.choice(trees1)
    tree2(tree2_height)


def random_height():
    return random.randint(50,200)

def generate_maple():
    '''
    
    :precondition:
    :postcondition:
    '''
    maple =[True, False]
    r = random.choice(maple)
    if r is True:
        tree3_height = random_height()
        draw_maple(tree3_height)
        # ink = tree1_height+ tree2_height+tree3_height+400+
        print(tree1_height,tree2_height,tree3_height, )
        t.forward(100)
    else:
        print(tree1_height,tree2_height)

# def ink():
#     '''
    
#     :precondition:
#     :postcondition:
#     '''
#     tree3_height = random_height()
#     tree3_drawn = generate_maple(tree3_height)
#     if tree3_drawn is not None:
#         print(tree1_height,tree2_height,tree3_drawn)
#     else:
#         print(tree1_height,tree2_height)
# # generate_trees()

def main():
    '''
    
    :precondition:
    :postcondition:
    '''
    house = input("you want house? y/n ")
    if house == 'y':
        w=int(input("how big: "))
        colour = input('whats the color? ')
        t.setup(1500, 800)
        # t.speed(0)
        t.backward(200)
        t.forward(100)
        generate_tree1()
        t.forward(100)
        draw_house(w,colour)
        t.forward(100)
        generate_tree2()
        t.forward(100)
        generate_maple()
        t.done()

    else:
        t.setup(1500, 800)
        t.backward(200)
        t.forward(100)
        generate_tree1()
        t.forward(100)
        generate_tree2()
        t.forward(100)
        generate_maple()
        t.done()

main()

# draw_house(100)
t.done()