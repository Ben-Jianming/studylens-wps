import unittest, sys
from pathlib import Path
sys.path.insert(0,str(Path.cwd()/"Offline"))
import engine

class TestOffline(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.sp,cls.tr=engine.load()
    def run_set(self,domain,pairs):
        output=engine.translate(self.sp,self.tr,[source for source,_ in pairs],domain)
        self.assertEqual(len(pairs),len(output))
        for (src,phrases),result in zip(pairs,output):
            with self.subTest(domain=domain,source=src):
                self.assertTrue(result)
                self.assertNotRegex(result,r"X\d+|<unk>|▁")
                for phrase in phrases:self.assertIn(phrase,result)
    def test_db(self):
        self.run_set("db",[
            ("A foreign key references the primary key of another table.",["外键","主键"]),
            ("Identify all functional dependencies in this relation.",["函数依赖","关系"]),
            ("Each candidate key must uniquely identify a tuple.",["候选键","唯一标识","元组"]),
            ("A table may have multiple foreign keys.",["外键"]),
            ("The primary key of a table cannot contain null values.",["主键","不","空值"]),
            ("Normalization reduces data redundancy.",["规范化","冗余"]),
        ])
    def test_java(self):
        self.run_set("java",[
            ("Explain how recursion works.",["递归"]),
            ("A constructor creates a new instance of a class.",["构造器","类","实例"]),
            ("Overloading and overriding",["方法重载","方法重写"]),
            ("Java supports method overriding and method overloading.",["重载","重写"]),
            ("A subclass can override an inherited instance method.",["子类","重写","实例方法"]),
            ("Method overloading allows different parameter lists.",["方法重载","参数列表"]),
        ])
    def test_math(self):
        self.run_set('math',[
            ("Which of the following statements is not necessarily true?",["不一定"]),
            ("Calculate the sample mean and the standard deviation.",["样本均值","标准差"]),
            ("The graph is connected if and only if there is a path between every pair of vertices.",["当且仅当"]),
            ("The null hypothesis is not necessarily false.",["原假设","不一定"]),
        ])
    def test_systems(self):
        self.run_set('os',[
            ("A process may enter the critical section only if it holds the lock.",["进程","临界区","持有锁","只有"]),
            ("A thread cannot enter the critical section unless it holds the lock.",["线程","临界区","除非","持有锁"]),
            ("A deadlock occurs when both processes are waiting for resources.",["死锁"]),
            ("Mutual exclusion protects a shared resource.",["互斥","共享资源"]),
        ])
    def test_code(self):
        for domain,source in [('java','print(int value)'),('java','public class Student extends Person'),('db','CREATE TABLE customer ('),('db','PRIMARY KEY (\x60branchNo\x60)'),('os','mov eax,0')]:
            self.assertEqual(engine.translate(self.sp,self.tr,[source],domain)[0],source)

if __name__=='__main__':unittest.main(verbosity=2)
